package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.util.*;
import static com.produs.journey.JourneyData.*;

@Service @RequiredArgsConstructor
class JourneyStore {
    private final JdbcTemplate db;
    final JourneySettings flags;
    record Journal(UUID id,UUID owner, UUID product,int version,List<Entry> entries){
        Entry at(int version,String kind){
            check(version>0&&version<=entries.size());
            var e=entries.get(version-1);check(kind.equals(e.kind()));return e;
        }
        Entry last(String kind){
            return entries.reversed().stream().filter(e->kind.equals(e.kind()) ||
                kind.equals("guide") && e.kind().equals("response") && e.data().has("guide")).findFirst().orElse(null);
        }
        Entry latest(String kind){
            var e=last(kind); check(e!=null);return e;
        }
        boolean changedSince(int from,String... kinds) {
            return entries.stream().anyMatch(e->e.version()>from&&List.of(kinds).contains(e.kind()));
        }
    }
    record Entry(int version,UUID command,String kind,ObjectNode data,long time){}
    record Command(UUID command,int version,String kind,ObjectNode data) {
        void validate(){check(command!=null&&kind!=null&&data!=null&&version>=0&&data.toString().length()<=24000);}
    }

    UUID actor(User user) {
        allow(flags.isEnabled()&&user!=null&&user.getId()!=null);
        return user.getId();
    }
    UUID owner(User u){
        UUID owner=actor(u);
        allow(u.getRole()==User.UserRole.PRODUCT_OWNER);
        return owner;
    }
    void product(UUID owner,UUID product) {
        if(product!=null) allow(db.queryForObject("select count(*) from product_profiles where owner_id=? and id=?",
                Integer.class,owner,product)==1);
    }
    UUID lookup(User u, UUID product, boolean create) {
        UUID owner=owner(u);
        if(create)db.queryForObject("select id from users where id=? for update",UUID.class,owner);
        product(owner,product);
        String slot=product==null?"idea":product.toString();
        var list=db.queryForList("select id from owner_journeys where owner_id=? and slot=?",UUID.class,owner,slot);
        if(!list.isEmpty())return list.getFirst();
        if(!create)return null;
        allow(flags.isDrafts());
        var id=UUID.randomUUID();
        db.update("insert into owner_journeys(id,owner_id,product_id,slot,revision,created_ms) values(?,?,?,?,0,?)",id,owner,product,slot,now());
        return id;
    }
    Journal lock(User u, UUID journey){
        UUID owner=owner(u);
        var rows=db.query("select product_id,revision from owner_journeys where id=? and owner_id=? for update",
                (rs,i)->new Journal(journey,owner,rs.getObject(1,UUID.class),rs.getInt(2),new ArrayList<>()),journey,owner);
        allow(rows.size()==1);
        var j=rows.getFirst();product(owner,j.product());
        j.entries().addAll(db.query("select revision,command_id,kind,body,created_ms from journey_entries where journey_id=? order by revision",
                (rs,i)->new Entry(rs.getInt(1),rs.getObject(2,UUID.class),rs.getString(3),read(rs.getString(4)),rs.getLong(5)),journey));
        return j;
    }
    Entry replay(Journal j,Command c){
        c.validate();
        for(var e:j.entries())if(e.command().equals(c.command())){
            current(hash(c).equals(db.queryForObject("select fingerprint from journey_entries where journey_id=? and revision=?",String.class,j.id(),e.version())));
            return e;
        }
        current(j.version()==c.version());return null;
    }
    Entry append(Journal j,Command c,ObjectNode data){
        return append(j,c,data,c.kind());
    }
    Entry append(Journal j,Command c,ObjectNode data,String kind){
        int v=j.version()+1; long time=now();
        current(db.update("update owner_journeys set revision=? where id=? and revision=?",v,j.id(),j.version())==1);
        db.update("insert into journey_entries(journey_id,revision,command_id,fingerprint,actor,kind,body,created_ms) values(?,?,?,?,?,?,?,?)",
                j.id(),v,c.command(),hash(c),j.owner(),kind,data.toString(),time);
        return new Entry(v,c.command(),kind,data,time);
    }
    void attach(Journal j,UUID product){
        check(j.product()==null);product(j.owner(),product);
        current(db.update("update owner_journeys set product_id=?,slot=? where id=? and product_id is null",
                product,product.toString(),j.id())==1);
    }
}
