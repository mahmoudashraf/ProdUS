package com.produs.talent;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/** Synthetic prior decisions for tests of established consumers, never a runtime seed. */
public class TalentFixture {
    public static void vetted(JdbcTemplate db,UUID lead,UUID id,boolean team,UUID service){
        if(!team) db.update("insert into talent_enrollment values(?,?,current_timestamp)",lead,"test-"+lead);
        db.update("""
             insert into talent_applications(id,lead,team,state,curated,opted_in,capacity,starts,until_date,currency,
                portfolio,experience,skills,services,revision,updated)
             values(?,?,?,'VERIFIED',true,true,2,current_date,?,'USD',
                'https://example.org','Delivered product launches','SQL',?,1,current_timestamp)
             """,id,lead,team,java.time.LocalDate.now().plusDays(30),service.toString());
    }
}
