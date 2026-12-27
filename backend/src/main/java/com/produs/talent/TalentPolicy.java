package com.produs.talent;

import com.produs.entity.User;
import com.produs.experts.ExpertProfile;
import com.produs.teams.Team;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.*;
import java.util.*;

@Service
@RequiredArgsConstructor
public class TalentPolicy {
    final JdbcTemplate db;

    public record Setting(boolean curatedOnly,long revision) {}
    public record Candidate(UUID id, UUID lead, boolean team, String name, String leadName, String headline, String state,
                     boolean curated, boolean optedIn, int capacity, int remaining, LocalDate starts,
                     LocalDate until, String currency, Integer fee, String portfolio, String experience,
                     String skills, List<UUID> services, String note, long revision, boolean ready,
                     String photo, int completed) {}

    Setting setting(boolean lock) {
        return db.queryForObject("select curated_only,revision from talent_policy where id=1"+(lock?" for update":""),
                (r,i)->new Setting(r.getBoolean(1),r.getLong(2)));
    }

    // Serialise short decision transactions, including the last available place. No model or network call under this lock.
    public void lock() { setting(true); }

    static List<UUID> ids(String values){
        return Arrays.stream(values.split(",")).map(UUID::fromString).toList();
    }

    // Only an independently approved lead may represent a team. Membership does not grant a listing.
    private static final String PEOPLE = """
        select a.*,p.display_name,
              case when a.team then t.name else p.display_name end as public_name,
              case when a.team then t.headline else p.headline end as headline,
              case when a.team then t.profile_photo_url else p.profile_photo_url end as portrait,
              (select count(*) from talent_requests w where w.state='ACCEPTED'
                 and w.candidate=a.id and w.lead=a.lead) as completed,
              person.starts as lead_starts,
              (select count(*) from talent_requests w where w.state in ('ASSIGNED','DELIVERED')
                 and (w.lead=a.lead or exists(select 1 from quote_roles qr
                     where qr.request_id=w.id and qr.contributor=a.lead and qr.agreed))) +
              (select count(*) from milestone_contributions c
                 join milestones m on m.id=c.milestone_id
                 join project_workspaces ws on ws.id=m.workspace_id
                 join package_instances pkg on pkg.id=ws.package_instance_id
                 where c.expert_id=a.lead and c.state in ('ACTIVE','SUBMITTED','CHANGES')
                 and m.status<>'ACCEPTED' and ws.status<>'CLOSED' and pkg.status<>'CLOSED') as used_slots,
              case when p.active and p.availability in ('AVAILABLE','LIMITED')
                 and ((not a.team and a.id=p.id and p.solo_mode) or
                   (a.team and t.active and t.manager_id=a.lead and t.verification_status<>'SUSPENDED'
                    and person.state='VERIFIED' and person.opted_in and person.until_date>=current_date
                    and person.capacity>0)) then true else false end as ready_now,
              person.capacity as lead_capacity
        from talent_applications a
        join talent_enrollment e on a.lead=e.user_id
        join expert_profiles p on p.user_id=a.lead
        left join teams t on a.team and a.id=t.id
        left join talent_applications person on person.id=p.id and not person.team
        """;

    List<Candidate> rows(String where, Object... args) {
        return db.query(PEOPLE+where+" order by a.updated desc,a.id",(r,i)->{
            int capacity=r.getInt("capacity");
            int remaining=Math.min(capacity,r.getInt("lead_capacity"))-r.getInt("used_slots");
            var starts=r.getObject("starts",LocalDate.class);
            var leadStarts=r.getObject("lead_starts",LocalDate.class);
            if (leadStarts!=null && starts.isBefore(leadStarts))starts=leadStarts;
            return new Candidate(r.getObject("id",UUID.class),r.getObject("lead",UUID.class),r.getBoolean("team"),
                    r.getString("public_name"),r.getString("display_name"),r.getString("headline"),r.getString("state"),
                    r.getBoolean("curated"),r.getBoolean("opted_in"),capacity,Math.max(0,remaining),
                    starts,r.getObject("until_date",LocalDate.class),r.getString("currency"),
                    r.getObject("fee",Integer.class),r.getString("portfolio"),r.getString("experience"),r.getString("skills"),
                    ids(r.getString("services")),r.getString("note"),r.getLong("revision"),r.getBoolean("ready_now"),
                    r.getString("portrait"),r.getInt("completed"));
        },args);
    }

    List<Candidate> pool(String where,Object...args){
        return rows("""
                where a.state='VERIFIED' and a.opted_in and a.until_date>=current_date
                and (a.curated or not (select curated_only from talent_policy where id=1))
                """+where,args).stream().filter(c->c.ready() && c.remaining()>0).toList();
    }

    public boolean eligible(UUID id){
        return id!=null && !pool(" and a.id=?",id).isEmpty();
    }
    public boolean listed(Team team){ return eligible(team.getId()); }
    public boolean listed(ExpertProfile profile){ return eligible(profile.getId()); }
    public boolean individual(UUID user) { return !pool(" and a.lead=? and not a.team",user).isEmpty(); }
    public void require(UUID id) {
        if(!eligible(id))throw new ResponseStatusException(HttpStatus.CONFLICT,"This provider is no longer available.");
    }

    public Set<UUID> listedIds() {
        var ids = new HashSet<UUID>();
        for(var c:pool("")) ids.add(c.id());
        return ids;
    }
    public Set<UUID> teamServices(UUID team){
        return pool(" and a.id=? and a.team",team).stream().findFirst().map(c->Set.copyOf(c.services())).orElse(Set.of());
    }

    public void edited(UUID id) {
        if(id==null)return;
        lock();
        db.update("""
            update talent_applications set state='DRAFT',curated=false,revision=revision+1,updated=current_timestamp,
            note='Profile changed. Submit the new details for review.'
            where id=? and state in ('VERIFIED','SUBMITTED','CHANGES')
            """,id);
    }
    public boolean enrolled(User user){
        return db.queryForObject("select count(*) from talent_enrollment where user_id=?",Integer.class,user.getId())==1;
    }

    public Map<UUID,String> rosterNames(UUID team) {
        return db.query("""
            select m.user_id,p.display_name from team_members m
            join expert_profiles p on p.user_id=m.user_id and p.active
            join talent_applications a on a.id=p.id and a.lead=m.user_id and not a.team
            where m.team_id=? and m.active and a.state='VERIFIED'
            """,r->{
            var names=new HashMap<UUID,String>();
            while(r.next())names.put(r.getObject(1,UUID.class),r.getString(2));
            return names;
        },team);
    }

    static void require(boolean allowed){
        if(!allowed)throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Not permitted for this account.");
    }
    static void current(boolean valid){
        if(!valid)throw new ResponseStatusException(HttpStatus.CONFLICT,"Details changed or unavailable. Refresh and check again.");
    }
    static void check(boolean valid){
        if(!valid)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Check the service, dates and offer details.");
    }
}
