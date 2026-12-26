package com.produs.packages;

import com.produs.catalog.ServiceModule;
import com.produs.teams.Team;
import com.produs.teams.TeamRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TeamMatchService {

    private final PackageModuleRepository packageModuleRepository;
    private final TeamRepository teamRepository;
    private final com.produs.talent.TalentPolicy policy;

    @Transactional(readOnly = true)
    public List<TeamRecommendation> recommend(UUID packageId) {
        List<PackageModule> packageModules = packageModuleRepository.findByPackageInstanceIdOrderBySequenceOrderAsc(packageId);
        if (packageModules.isEmpty()) {
            return List.of();
        }

        List<ServiceModule> serviceModules = packageModules.stream()
                .map(PackageModule::getServiceModule)
                .toList();

        return teamRepository.findByActiveTrueOrderByCreatedAtDesc().stream()
                .filter(team -> !team.getManager().getId().equals(packageModules.getFirst().getPackageInstance().getOwner().getId()))
                .map(team -> scoreTeam(team, serviceModules))
                .filter(recommendation -> recommendation.score() > 0.0)
                .sorted(Comparator.comparingDouble(TeamRecommendation::score).reversed())
                .limit(5)
                .toList();
    }

    private TeamRecommendation scoreTeam(Team team, List<ServiceModule> serviceModules) {
        var services = policy.teamServices(team.getId());
        var reasons = new ArrayList<String>();
        Set<UUID> covered = new LinkedHashSet<>();
        for (var module : serviceModules) {
            if (services.contains(module.getId()) && covered.add(module.getId())) {
                reasons.add("Offers " + module.getName());
            }
        }
        return new TeamRecommendation(team, (double)covered.size()/serviceModules.size(), reasons);
    }

    public record TeamRecommendation(Team team, double score, List<String> reasons) {}
}
