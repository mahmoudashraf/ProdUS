package com.produs.talent;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.produs.ai.LoomAIIntegrationService;
import com.produs.catalog.ServiceModule;
import com.produs.catalog.ServiceModuleRepository;
import com.produs.entity.User;
import com.produs.product.ProductProfileRepository;
import com.produs.workspace.ProjectWorkspaceRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

import static com.produs.talent.TalentPolicy.*;

@RestController
@RequestMapping("/api/talent")
@RequiredArgsConstructor
public class TalentMatching {
    private final TalentPolicy policy;
    private final TeamCoverage coverage;
    private final ProductProfileRepository products;
    private final ServiceModuleRepository modules;
    private final ProjectWorkspaceRepository workspaces;
    private final LoomAIIntegrationService ai;
    private final ObjectMapper json;

    @Value("${produs.talent.assistance:false}") private boolean assistance;

    public record Need(@NotNull UUID product,@Size(min=1,max=6) @NotNull List<@NotNull UUID> services,
                @NotBlank @Size(max=800) String outcome,@NotBlank @Size(max=500) String proof,
                @Size(max=300) String stack,@FutureOrPresent @NotNull LocalDate due,
                @Min(1) @Max(100000000) Integer budget,@NotNull @Pattern(regexp="USD|EUR|GBP") String currency,
                @Pattern(regexp="[a-zA-Z0-9_:\\-]{1,128}") String finding) {}

    public record Coverage(String service,String person,boolean lead) {}
    public record Match(UUID id,String name,boolean team,String lead,String skills,String portfolio,String experience,
                        int remaining,LocalDate starts,LocalDate until,Integer fee,String currency,long revision,
                        List<String> reasons,List<String> gaps,int score,String photo,String headline,int completed,
                        List<Coverage> coverage) {}

    record Label(UUID id,String name) {}
    record Product(UUID id,String name,String stack,List<Label> workspaces) {}
    record Options(boolean assistance,List<Product> products) {}

    @GetMapping("/products")
    Options products(@AuthenticationPrincipal User owner){
        var list = products.findByOwnerIdOrderByCreatedAtDesc(owner.getId()).stream().map(p ->
                new Product(p.getId(),p.getName(),p.getTechStack(),workspaces.findByPackageInstanceProductProfileId(p.getId())
                        .stream().filter(w->w.getOwner().getId().equals(owner.getId())
                                && w.getPackageInstance().getOwner().getId().equals(owner.getId()) && !"CLOSED".equals(w.getStatus().name()))
                        .map(w->new Label(w.getId(),w.getName())).toList())).toList();
        return new Options(assistance,list);
    }

    List<ServiceModule> validate(User user,Need n){
        require(user.getRole()==User.UserRole.PRODUCT_OWNER && products.findById(n.product())
                .filter(p->p.getOwner().getId().equals(user.getId())).isPresent());
        check(!n.due().isBefore(LocalDate.now()) && new HashSet<>(n.services()).size()==n.services().size());
        var services=modules.findAllById(n.services());
        check(services.size()==n.services().size() && services.stream().allMatch(m->m.isActive() && m.isVisible()));
        return services;
    }

    private static Set<String> words(String text){
        return Arrays.stream(Objects.toString(text,"").toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}+#.]+"))
                .filter(s->s.length()>1 && !Set.of("of","to","the","with","for","and","in","our","on","is","an").contains(s))
                .collect(Collectors.toCollection(TreeSet::new));
    }

    private Optional<Match> fit(Candidate c,Need n,UUID owner){
        if(!c.services().containsAll(n.services()) || c.starts().isAfter(n.due())
                || c.remaining()<1 || !c.ready())return Optional.empty();
        var places=coverage.places(c,owner,n.services(),n.due());
        if(!TeamCoverage.covered(places))return Optional.empty();
        var people=places.stream().map(p->new Coverage(p.label(),
                p.lead()?c.leadName():p.members().getFirst().name(),p.lead())).toList();
        List<String> reasons=new ArrayList<>(),gaps=new ArrayList<>();
        int score=40;
        reasons.add(n.services().size()==1?"Offers this service":"Covers all "+n.services().size()+" services");
        if(c.team()==(n.services().size()>1)){
            score+=6;
            reasons.add(c.team()?"One lead for the whole brief":"Focused individual support");
        }
        var stack=words(n.stack());
        var overlap=words(c.skills());
        overlap.retainAll(stack);
        if(!overlap.isEmpty()){
            score+=Math.min(20,overlap.size()*5);
            reasons.add("Shared skills: "+String.join(", ",overlap));
        }
        stack.removeAll(overlap);
        if(!stack.isEmpty())gaps.add("Confirm experience with "+String.join(", ",stack));
        var related=words(c.experience());
        related.retainAll(words(n.outcome()));
        if(!related.isEmpty()){
            score+=Math.min(12,related.size()*3);
            reasons.add("Related experience: "+String.join(", ",related.stream().limit(4).toList()));
        }
        if(c.starts().isAfter(LocalDate.now()))gaps.add("Available from "+c.starts());
        else {score+=5;reasons.add("Available now");}
        score+=Math.min(3,c.remaining());
        if(c.fee()==null || !c.currency().equals(n.currency()))gaps.add("Request a quote in "+n.currency());
        else if(n.budget()!=null){
            if(c.fee()>n.budget())return Optional.empty();
            reasons.add("Starting price within budget");
            score+=5;
        }
        return Optional.of(new Match(c.id(),c.name(),c.team(),c.leadName(),c.skills(),c.portfolio(),
                c.experience(),c.remaining(),c.starts(),c.until(),c.fee(),c.currency(),c.revision(),reasons,gaps,score,
                c.photo(),c.headline(),c.completed(),people));
    }

    @PostMapping("/match")
    public List<Match> match(@AuthenticationPrincipal User owner,@Valid @RequestBody Need need){
        validate(owner,need);
        return ranked(owner,need).stream().limit(5).toList();
    }

    List<Match> ranked(User owner,Need need) {
        return policy.pool("""
                and a.lead<>? and not exists(select 1 from peer_blocks b
                 where (b.blocker=? and b.blocked=a.lead) or (b.blocked=? and b.blocker=a.lead))
                """,owner.getId(),owner.getId(),owner.getId()).stream()
                .flatMap(c->fit(c,need,owner.getId()).stream())
                .sorted(Comparator.comparingInt(Match::score).reversed().thenComparing(Match::starts).thenComparing(Match::id))
                .toList();
    }

    // A one-off, explicit request can only select questions from a closed set.
    // Model prose and indexed profile names are never rendered as recommendations.
    record Prompt(String question,String field) {}
    static final Map<String,Prompt> QUESTIONS=Map.of(
            "outcome",new Prompt("What user outcome would make this work worthwhile?","Outcome"),
            "proof",new Prompt("What evidence should the provider return before you accept delivery?","How to verify"),
            "stack",new Prompt("Which technologies must the provider have used before?","Stack"),
            "budget",new Prompt("Is there a budget ceiling the quote must respect?","Budget"),
            "timing",new Prompt("Does the deadline leave time to check the delivered work?","Due date"));
    record Advice(boolean assisted,List<Prompt> questions){}
    @PostMapping("/brief-check")
    Advice advice(@AuthenticationPrincipal User owner,@Valid @RequestBody Need need){
        var services=validate(owner,need);
        if(assistance)try{
            var context=Map.of("services",services.stream().map(ServiceModule::getName).toList(),
                    "outcome",need.outcome(),"proof",need.proof(),"stack",Objects.toString(need.stack(),""),
                    "hasBudget",need.budget()!=null,"due",need.due());
            var response=ai.queryOnce(owner,new LoomAIIntegrationService.AssistantQueryRequest(null,
                    "Select up to 3 areas in this service brief most needing clarification. Only return a JSON array of unique strings from outcome, proof, stack, budget, timing. No people, actions or free text. Data: "+json.writeValueAsString(context),
                    "thinker","service_brief",null));
            if(response.success() && response.answer()!=null && response.answer().length()<=128){
                var keys=json.readerFor(String[].class).with(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                        .<String[]>readValue(response.answer());
                if(keys.length>0 && keys.length<=3 && Set.of(keys).stream().allMatch(QUESTIONS::containsKey))
                    return new Advice(true,Arrays.stream(keys).map(QUESTIONS::get).toList());
            }
        }catch(Exception unavailable){ /* Use the local checklist, never retry a model call. */ }
        return new Advice(false,List.of(QUESTIONS.get("proof"),QUESTIONS.get(need.budget()==null?"budget":"timing")));
    }
}
