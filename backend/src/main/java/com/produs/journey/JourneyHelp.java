package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;
import static com.produs.journey.JourneyStore.*;
import static com.produs.journey.JourneyData.*;

@Service @RequiredArgsConstructor
class JourneyHelp {
    private final com.produs.talent.TalentPolicy policy;
    private final JourneyStore store;
    private final JdbcTemplate db;
    static final String[] ROLES={"Business analyst","Business developer","Market researcher","Product designer",
            "Operations specialist","Security engineer","DevOps engineer","Performance engineer","Software engineer"};
    private static final String OFFER="""
            select o.provider,o.revision,o.body,o.updated_ms,p.display_name,p.availability,p.timezone
            from journey_offers o join expert_profiles p on p.user_id=o.provider
            where p.active and p.availability in ('AVAILABLE','LIMITED')
            """;
    private UUID actor(User u){allow(store.flags.isHelp());return store.actor(u);}

    ObjectNode mine(User user){
        UUID provider=actor(user);
        return db.query("select body,revision,updated_ms from journey_offers where provider=?",
                (r,i)->read(r.getString(1)).put("revision",r.getInt(2)).put("updated",r.getLong(3)),provider)
                .stream().findFirst().orElseGet(()->obj("revision",0));
    }

    @Transactional
    public ObjectNode publish(User u,ObjectNode d){
        var provider=actor(u);
        allow(!db.queryForList("select id from expert_profiles where user_id=? and active for update",UUID.class,provider).isEmpty());
        var existing=mine(u);
        int revision=existing.path("revision").intValue();
        current((!d.has("revision") && revision==0) ||
                d.has("revision") && num(d,"revision",0,Integer.MAX_VALUE)==revision);
        if(d.path("paused").asBoolean()){
            current(revision>0);
            existing.remove(List.of("revision","updated"));
            existing.put("paused",true);
            db.update("update journey_offers set revision=revision+1,body=?,updated_ms=? where provider=?",
                    existing.toString(),now(),provider);
            return mine(u);
        }
        String basis=one(d,"basis","fixed","hourly","quote");
        allow(policy.enrolled(u));
        var offer=obj("role",one(d,"role",ROLES),"deliverable",text(d,"deliverable",400),"language",text(d,"language",80),
                "mode",one(d,"mode","review","lead"),"currency",one(d,"currency","USD","EUR","GBP"),
                "basis",basis,"terms",text(d,"terms",400),"window",text(d,"window",120),"valid",future(d,"valid"));
        if(!basis.equals("quote")){
            int rate=num(d,"rate",1,10000000),low=60,high=60;
            if(basis.equals("hourly")){
                low=num(d,"minMinutes",1,6000);high=num(d,"maxMinutes",low,6000);
            }
            int fee=num(d,"fees",0,10000000);
            offer.put("rate",rate).put("minMinutes",low).put("maxMinutes",high).put("fees",fee)
                    .put("min",Math.round(rate*(long)low/60.0)+fee).put("max",Math.round(rate*(long)high/60.0)+fee);
        }
        if(db.update("update journey_offers set revision=revision+1,body=?,updated_ms=? where provider=?",offer.toString(),now(),provider)==0)
            db.update("insert into journey_offers(provider,revision,body,updated_ms) values(?,1,?,?)",provider,offer.toString(),now());
        return mine(u);
    }

    private String future(JsonNode n,String key){
        LocalDate date=day(n,key);check(!date.isBefore(LocalDate.now()));return date.toString();
    }
    List<ObjectNode> offers(User u){
        var owner=actor(u);
        return db.query(OFFER+" and o.provider<>? order by o.updated_ms desc",(r,i)->read(r.getString(3))
            .put("recipient",r.getString(1)).put("revision",r.getInt(2)).put("updated",r.getLong(4))
            .put("name",r.getString(5)).put("availability",r.getString(6)).put("timezone",r.getString(7)),owner)
            .stream().filter(n->!n.path("paused").asBoolean()&&!day(n,"valid").isBefore(LocalDate.now()))
            .filter(n->policy.individual(id(n,"recipient"))).toList();
    }
    private ObjectNode preview(User u,Journal j,JsonNode d){
        var owner=actor(u);
        var mode=one(d,"mode","colleague","review","lead");
        var brief=obj("mode",mode,"question",text(d,"question",500),"output",text(d,"output",400),"due",future(d,"due"));
        if(d.has("step"))brief.put("step",one(d,"step","goal","fact","guide","plan","proof","decision","home"));
        var guide=j.last("guide");
        if(d.has("guide")){
            current(guide!=null&&guide.version()==num(d,"guide",1,j.version()));
            brief.set("questions",guide.data().path("guide"));
        }
        UUID recipient;
        if(mode.equals("colleague")){
            var ids=db.queryForList("select id from users where lower(email)=lower(?) and id<>?",UUID.class,text(d,"email",250),owner);
            check(ids.size()==1);recipient=ids.getFirst();
        }else{
            recipient=id(d,"recipient");
            var offer=offers(u).stream().filter(o->o.path("recipient").asText().equals(recipient.toString())
                    &&o.path("revision").intValue()==num(d,"offer",1,Integer.MAX_VALUE)&&o.path("mode").asText().equals(mode)).findFirst();
            current(offer.isPresent());
            brief.set("offer",offer.get());brief.put("ceiling",num(d,"ceiling",0,1000000000));
        }
        return obj("recipient",recipient,"address",mode.equals("colleague")?text(d,"email",250):brief.path("offer").path("name").asText(),
                "shared",brief,"scope",j.version(),"guide",guide==null?0:guide.version());
    }
    ObjectNode execute(User u,Journal j,Command c){
        actor(u);
        var d=c.data();
        if(c.kind().equals("brief"))return preview(u,j,d);
        if(c.kind().equals("send")){
            var draft=j.latest("brief");
            current(j.version()==draft.version()&&num(d,"brief",1,j.version())==draft.version()&&draft.time()+900000>now());
            var shared=draft.data().path("shared");
            future(shared,"due");
            UUID recipient=id(draft.data(),"recipient");
            if(shared.has("offer")){
                policy.lock();
                db.queryForList("select provider from journey_offers where provider=? for update",UUID.class,recipient);
                current(offers(u).contains(shared.path("offer")));
            }else current(db.queryForObject("select count(*) from users where id=? and lower(email)=lower(?)",Integer.class,recipient,draft.data().path("address").asText())==1);
            UUID ref=UUID.randomUUID();
            db.update("insert into journey_briefs(id,journey_id,recipient,revision,state,brief,updated_ms) values(?,?,?,1,'sent',?,?)",
                    ref,j.id(),recipient,shared.toString(),now());
            return obj("id",ref,"recipient",recipient,"brief",draft.version(),"state","sent");
        }
        var b=load(id(d,"id"),j.id(),null);
        current(b.path("version").asInt()==num(d,"version",1,Integer.MAX_VALUE));
        String action=one(d,"action","accept-quote","decline","cancel","revise","apply-feedback");
        String state=b.path("state").asText();
        current(!Set.of("cancelled","declined","reviewed").contains(state));
        ObjectNode result=obj("id",d.path("id"),"previous",b.path("version"),"action",action);
        String after=switch(action){
            case "accept-quote" -> {
                policy.lock();
                current("quoted".equals(state));
                var quote=b.path("quote");future(quote,"valid");future(quote,"due");
                db.queryForList("select provider from journey_offers where provider=? for update",UUID.class,id(b,"recipient"));
                current(offers(u).contains(b.path("brief").path("offer")));
                check(quote.path("total").asLong()<=b.path("brief").path("ceiling").asLong());
                result.set("quote",quote);
                // A scope agreement is not a payment or a booking.
                yield "agreed";
            }
            case "apply-feedback" -> {
                current("replied".equals(state));
                var selected=strings(d,"selected",12,4);
                var edits=b.path("feedback").path("edits");
                var guide=j.last("guide");
                if(!selected.isEmpty()){
                    var sent=j.entries().stream().filter(e->e.kind().equals("send")&&e.data().path("id").equals(b.get("id"))).findFirst().orElseThrow(JourneyData::bad);
                    var draft=j.at(sent.data().path("brief").asInt(),"brief");
                    current(guide!=null&&guide.version()==num(d,"guide",1,j.version())&&guide.version()==draft.data().path("guide").asInt());
                }
                var updated=guide==null?obj():guide.data().deepCopy();
                for(String key:selected){
                    check(key.matches("0|[1-9][0-9]?")&&edits.has(Integer.parseInt(key)));
                    var edit=edits.get(Integer.parseInt(key));
                    int index=num(edit,"index",0,updated.path("guide").size()-1);
                    ((com.fasterxml.jackson.databind.node.ArrayNode)updated.path("guide")).set(index,edit.path("text"));
                }
                result.set("selected",d.path("selected"));if(!selected.isEmpty())result.set("guide",updated.path("guide"));
                result.set("recipient",b.path("recipient"));yield "reviewed";
            }
            case "decline" -> "declined";
            case "revise" -> {current("quoted".equals(state));yield "revision-requested";}
            default -> "cancelled";
        };
        db.update("update journey_briefs set state=?,revision=revision+1,updated_ms=? where id=?",after,now(),id(d,"id"));
        return result.put("state",after);
    }

    private static final String BRIEFS="select id,recipient,revision,state,brief,proposal,feedback,updated_ms from journey_briefs ";
    private List<ObjectNode> rows(String condition,Object...args){
        return db.query(BRIEFS+condition,(r,i)->obj("id",r.getString(1),"recipient",r.getString(2),
                "version",r.getInt(3),"state",r.getString(4),"brief",read(r.getString(5)),
                "quote",r.getString(6)==null?null:read(r.getString(6)),"feedback",r.getString(7)==null?null:read(r.getString(7)),
                "updated",r.getLong(8)),args);
    }
    private ObjectNode load(UUID id,UUID j,UUID recipient){
        var rows=rows("where id=? and "+(j==null?"recipient":"journey_id")+"=? for update",id,j==null?recipient:j);
        allow(rows.size()==1);return rows.getFirst();
    }
    List<ObjectNode> sent(Journal j){return rows("where journey_id=? order by updated_ms desc",j.id());}
    List<ObjectNode> inbox(User u){
        return rows("""
                where recipient=? and state not in ('cancelled','declined','reviewed')
                and exists(select 1 from owner_journeys j where j.id=journey_briefs.journey_id
                and (j.product_id is null or exists(select 1 from product_profiles p where p.id=j.product_id and p.owner_id=j.owner_id)))
                order by updated_ms desc
                """,actor(u));
    }
    @Transactional
    public ObjectNode reply(User u,UUID id,ObjectNode d){
        var b=load(id,null,actor(u));
        allow(inbox(u).stream().anyMatch(row->row.get("id").equals(b.get("id"))));
        current(b.path("version").intValue()==num(d,"version",1,Integer.MAX_VALUE));
        String state=b.path("state").asText(),action=one(d,"action","decline","quote","reply");
        current(!state.equals("replied"));
        var brief=b.path("brief");
        String after;
        if(action.equals("quote")){
            policy.lock();
            current(policy.individual(u.getId()));
            check(brief.has("offer")&&!state.equals("agreed"));
            var quote=obj("scope",text(d,"scope",400),"total",num(d,"total",0,1000000000),
                    "currency",brief.path("offer").path("currency"),"valid",future(d,"valid"),"due",future(d,"due"));
            check(!day(quote,"valid").isAfter(day(quote,"due")));
            db.update("update journey_briefs set proposal=? where id=?",quote.toString(),id);
            after="quoted";
        }else if(action.equals("reply")){
            current(!brief.has("offer")||"agreed".equals(state));
            var feedback=obj("note",text(d,"note",1500),"limits",text(d,"limits",400));
            var edits=d.path("edits");check(edits.isArray()&&edits.size()<=12);
            var out=feedback.putArray("edits");Set<Integer> seen=new HashSet<>();
            for(var edit:edits){
                int index=num(edit,"index",0,11);check(seen.add(index));out.add(obj("index",index,"text",text(edit,"text",300)));
            }
            db.update("update journey_briefs set feedback=? where id=?",feedback.toString(),id);
            after="replied";
        }else after="declined";
        db.update("update journey_briefs set revision=revision+1,state=?,updated_ms=? where id=?",after,now(),id);
        return obj("state",after);
    }
}
