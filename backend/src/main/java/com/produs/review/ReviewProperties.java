package com.produs.review;

import lombok.Getter;
import lombok.Setter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.UUID;

@Getter
@Setter
@Component
@ConfigurationProperties("produs.review")
public class ReviewProperties {
    public static boolean supportsSecurityGuidance(String category) {
        return SecurityDetail.category(category) != null;
    }

    private boolean enabled;
    private boolean startsEnabled;
    private boolean ownerEnabled;
    private String backendApiKey;
    private String assertionSigningKey;
    private String issuer;
    private String audience;
    private String tenantId;
    private String customerId;
    private String deploymentId;
    private String connectionId;
    private String specialistId;
    private String releaseId;
    private long bindingRevision;
    private boolean progressEnabled;
    private boolean workerEnabled;
    private boolean openaiEnabled;
    private boolean ownerEvidenceEnabled;
    private boolean connectedRepositories;
    private boolean extendedRepositoryReview;
    private boolean skillStudioEnabled;
    private boolean adaptiveFollowUps;
    private boolean adaptiveDiscovery;
    private boolean findingValidationEnabled = true;
    private boolean trackOnlyChat;
    private String trackedChatModel = CodexReadiness.MODEL;
    private String repositoryChatSkill;
    private List<String> repositoryChatCatalog = List.of();
    private boolean repositoryChatPublished;

    boolean catalogChat() {
        return repositoryChatPublished || !repositoryChatCatalog.isEmpty();
    }

    boolean repositoryChat() {
        if (catalogChat()) {
            if (repositoryChatSkill!=null || !adaptive() || !adaptiveDiscovery) throw ReviewJson.denied();
            if (repositoryChatPublished && !repositoryChatCatalog.isEmpty()) throw ReviewJson.denied();
            if (!repositoryChatPublished) ChatSkills.validate(repositoryChatCatalog);
            return true;
        }
        if (repositoryChatSkill == null) return false;
        if (!adaptive() || !StudioSkill.topic(repositoryChatSkill) || ReviewPlan.inventory(repositoryChatSkill))
            throw ReviewJson.denied();
        return true;
    }
    private String managerProjection = "off";
    private int adaptiveTurnSeconds;
    private int adaptiveDeadlineSeconds = 600;
    private int adaptiveMaxEventBytes = 8192;
    private String adaptiveRelease;
    private long adaptiveRevision;
    private String archivedFixedRelease;
    private long archivedFixedRevision;

    boolean adaptive() {
        if (!CodexReadiness.MODEL.equals(trackedChatModel)
                && (!trackOnlyChat || !RepositoryTurn.ASTRA.equals(trackedChatModel))) throw ReviewJson.denied();
        if (trackOnlyChat && !adaptiveDiscovery) throw ReviewJson.denied();
        if (!adaptiveFollowUps) {
            if (adaptiveDiscovery) throw ReviewJson.denied();
            return false;
        }
        // Never reinterpret an existing release, an evidence worker or an unapproved time limit.
        if (!studioEnabled() || !extendedRepositoryReview || !bound()
                || !releaseId.equals(adaptiveRelease) || bindingRevision != adaptiveRevision
                || !"shadow".equals(managerProjection)
                || adaptiveMaxEventBytes < (adaptiveDiscovery ? 8192 : 4096) || adaptiveMaxEventBytes > ReviewJson.MAX_BODY
                || adaptiveTurnSeconds < 3 || adaptiveTurnSeconds > RepositoryBudget.EXTENDED.seconds
                || adaptiveDeadlineSeconds < 1 || adaptiveDeadlineSeconds > Math.min(600,ReviewRuntimeClient.START_ASSERTION_SECONDS))
            throw ReviewJson.denied();
        return true;
    }

    boolean studioEnabled() {
        return skillStudioEnabled && connectedRepositories;
    }

    static final class RepositoryBudget {
        static final RepositoryBudget STANDARD = new RepositoryBudget(SourceReadiness.RESERVATION, 62);
        static final RepositoryBudget EXTENDED = new RepositoryBudget(300_000, 140);
        private static final int OVERHEAD_SECONDS = 8;

        final int micros;
        final int seconds;
        final String model;
        final java.util.function.Consumer<RepositoryTurn.Usage> recorder;

        private RepositoryBudget(int micros, int seconds) {
            this(micros, seconds, CodexReadiness.MODEL, null);
        }

        private RepositoryBudget(int micros, int seconds, String model, java.util.function.Consumer<RepositoryTurn.Usage> recorder) {
            this.micros = micros;
            this.seconds = seconds;
            this.model = model;
            this.recorder = recorder;
        }

        RepositoryBudget track(String model, java.util.function.Consumer<RepositoryTurn.Usage> recorder) {
            if (!CodexReadiness.MODEL.equals(model) && !RepositoryTurn.ASTRA.equals(model)) throw ReviewJson.denied();
            return new RepositoryBudget(0, seconds, model, java.util.Objects.requireNonNull(recorder));
        }

        int windowMillis() { return (seconds + OVERHEAD_SECONDS) * 1000; }

        RepositoryBudget within(long windowMillis) {
            int available = (int) (windowMillis / 1000) - OVERHEAD_SECONDS;
            // RepositoryTurn needs at least two whole seconds left after setup.
            if (available < 3) return null;
            return available >= seconds ? this : new RepositoryBudget(micros, available, model, recorder);
        }
    }

    RepositoryBudget repositoryBudget() {
        if (adaptive()) return new RepositoryBudget(RepositoryBudget.EXTENDED.micros, adaptiveTurnSeconds);
        return connectedRepositories && extendedRepositoryReview ? RepositoryBudget.EXTENDED : RepositoryBudget.STANDARD;
    }

    String admissionScope(Mode mode) {
        String scope = ReviewJson.hash(ReviewJson.json(List.of(authority(), mode.name(), pilotScope(mode))));
        if (mode == Mode.SOURCE && trackOnlyChat)
            scope = ReviewJson.hash(scope + ":chat-usage-v1" + trackedModelSuffix());
        if (mode == Mode.SOURCE && repositoryChat())
            scope = ReviewJson.hash(scope + (repositoryChatPublished ? ":repository-chat-published-v1" : repositoryChatCatalog.isEmpty()
                    ? ":repository-chat-v1:" + repositoryChatSkill
                    : ":repository-chat-catalog-v1:" + ReviewJson.json(repositoryChatCatalog)));
        // The worker pins the selection policy. Each grant freezes its own ordered IDs and content.
        if (mode == Mode.SOURCE && connectedRepositories)
            scope = ReviewJson.hash(scope + ":studio-only");
        // A receiver must never admit a cheaper review against a more expensive worker.
        if (mode == Mode.SOURCE && repositoryBudget() == RepositoryBudget.EXTENDED) {
            var budget = repositoryBudget();
            return ReviewJson.hash(scope + ":" + budget.micros + ":" + budget.seconds);
        }
        return scope;
    }

    // Keep existing Mini admissions stable; alternate models must match on both services.
    String trackedModelSuffix() {
        return CodexReadiness.MODEL.equals(trackedChatModel) ? "" : ":" + trackedChatModel;
    }
    private String codexSnapshot;
    private ReviewRepository repository;
    private Path repositoryTokenFile;
    private Path githubGrantDirectory;
    private Path githubCredentialsFile;

    PrivateGitHubAccess githubAccess(UUID owner, UUID product) {
        return new PrivateGitHubAccess(githubGrantDirectory, owner, product);
    }

    public String getCodexSnapshot() {
        return repository == null ? codexSnapshot : repository.digest();
    }
    private UUID sourceScanId;
    private UUID sourceProductId;
    private UUID sourceOwnerId;
    private Path sourceRoot = Path.of("/review/input");
    private String pilotId;
    private UUID syntheticScanId;
    private List<UUID> syntheticEvidenceIds = List.of();
    private boolean deliveryEnabled;
    private String bindingId;
    private String applicationSubject;
    private String mcpKey;
    private String runtimeKeyId;
    private String runtimeSecret;
    private String workerKeyId;
    private String workerSecret;
    private URI runtimeOrigin;

    @Value("${produs.mcp.api-key:}")
    private String ordinaryKey;

    boolean pilot() {
        return ownerEvidenceEnabled || sourceReview() || openaiEnabled || codexSnapshot != null || pilotId != null
                || syntheticScanId != null || !syntheticEvidenceIds.isEmpty();
    }

    boolean synthetic() {
        return pilot() && !ownerEvidenceEnabled && !sourceReview();
    }

    public boolean sourceReview() {
        return repositoryReview() || sourceScanId != null || sourceProductId != null || sourceOwnerId != null;
    }

    boolean repositoryReview() {
        return connectedRepositories || repository != null;
    }

    enum Mode { LEGACY, EVIDENCE, SOURCE }

    Mode workerMode() {
        if (sourceReview() && ownerEvidenceEnabled) throw ReviewJson.denied();
        return sourceReview() ? Mode.SOURCE : ownerEvidenceEnabled ? Mode.EVIDENCE : Mode.LEGACY;
    }

    Mode approvalMode(boolean ownerEvidence, boolean syntheticReview, String revision) {
        if (synthetic() != syntheticReview) throw ReviewJson.denied();
        if (revision != null) {
            if (ownerEvidence || !sourceReview() || (connectedRepositories
                    ? !revision.matches("[0-9a-f]{40}") : !source().revision().equals(revision))) throw ReviewJson.denied();
            return Mode.SOURCE;
        }
        if (ownerEvidence && ownerEvidenceEnabled) return Mode.EVIDENCE;
        if (ownerEvidence || ownerEvidenceEnabled || sourceReview()) throw ReviewJson.denied();
        return Mode.LEGACY;
    }

    boolean supports(Mode mode) {
        return switch (mode) {
            case SOURCE -> sourceReview();
            case EVIDENCE -> ownerEvidenceEnabled;
            case LEGACY -> !sourceReview() && !ownerEvidenceEnabled;
        };
    }

    ReviewSource source() {
        if (connectedRepositories || !sourceReview() || !pilotConfigured()) throw ReviewJson.denied();
        return repository == null ? ReviewSource.manifest(sourceRoot, codexSnapshot) : repository.source();
    }

    boolean pilotConfigured() {
        if (connectedRepositories) return bound() && ReviewJson.validId(pilotId)
                && repository == null && repositoryTokenFile == null && codexSnapshot == null
                && sourceOwnerId == null && sourceProductId == null && sourceScanId == null
                && syntheticScanId == null && syntheticEvidenceIds.isEmpty() && !(openaiEnabled && ownerEvidenceEnabled);
        if (sourceReview()) return bound() && ReviewJson.validId(pilotId)
                && sourceOwnerId != null && sourceProductId != null
                && (repository == null ? codexSnapshot != null && codexSnapshot.matches("[a-f0-9]{64}")
                    && sourceRoot != null && sourceRoot.isAbsolute() : codexSnapshot == null && sourceScanId == null)
                && syntheticScanId == null && syntheticEvidenceIds.isEmpty() && !(openaiEnabled && ownerEvidenceEnabled);
        if (ownerEvidenceEnabled) return bound() && ReviewJson.validId(pilotId)
                && codexSnapshot == null && syntheticScanId == null && syntheticEvidenceIds.isEmpty();
        return bound() && ReviewJson.validId(pilotId) && syntheticScanId != null
                && (codexSnapshot == null || codexSnapshot.matches("[a-f0-9]{64}"))
                && !syntheticEvidenceIds.isEmpty() && syntheticEvidenceIds.size() <= ReviewJson.MAX_REFS
                && syntheticEvidenceIds.stream().distinct().count() == syntheticEvidenceIds.size();
    }

    String pilotScope(Mode mode) {
        if (!pilotConfigured() || !supports(mode)) throw ReviewJson.denied();
        if (mode == Mode.EVIDENCE) return ReviewJson.hash(ReviewJson.json(List.of(pilotId, bindingId, applicationSubject,
                "owner-evidence-v1", OpenAiEvidenceClient.MODEL)));
        // The worker advertises the policy; each grant separately pins the owner, product and immutable commit.
        if (mode == Mode.SOURCE && adaptive()) return ReviewJson.hash(ReviewJson.json(List.of(
                pilotId, bindingId, applicationSubject, "owner-public-github-v1", ReviewRepository.POLICY,
                CodexReadiness.MODEL, AdaptivePolicy.pin(this))));
        if (mode == Mode.SOURCE && connectedRepositories) return fixedRepositoryScope();
        if (mode == Mode.SOURCE && repository != null) return ReviewJson.hash(ReviewJson.json(List.of(pilotId,
                bindingId, applicationSubject, sourceOwnerId, sourceProductId, ReviewRepository.POLICY,
                CodexReadiness.MODEL, repository.digest())));
        if (mode == Mode.SOURCE) return ReviewJson.hash(ReviewJson.json(List.of(pilotId, bindingId, applicationSubject,
                sourceOwnerId, sourceProductId, sourceScanId == null ? "export" : sourceScanId.toString(),
                "source-reliability-performance-v2", CodexReadiness.MODEL, codexSnapshot)));
        return ReviewJson.hash(ReviewJson.json(List.of(pilotId, bindingId, applicationSubject, syntheticScanId,
                syntheticEvidenceIds.stream().sorted().toList(), codexSnapshot == null ? OpenAiEvidenceClient.MODEL
                        : "codex-v1:" + CodexReadiness.MODEL + ":" + codexSnapshot)));
    }

    String fixedRepositoryScope() {
        if (!connectedRepositories || !pilotConfigured()) throw ReviewJson.denied();
        return ReviewJson.hash(ReviewJson.json(List.of(pilotId, bindingId, applicationSubject,
                "owner-public-github-v1", ReviewRepository.POLICY, CodexReadiness.MODEL)));
    }

    int admissionReservation(Mode mode) {
        return admissionReservation(mode, ReviewPlan.LEGACY);
    }

    int admissionReservation(Mode mode, ReviewPlan plan) {
        return reservation(mode) * switch (mode) {
            case SOURCE -> plan.turns() + (adaptive() ? AdaptivePolicy.optional(plan.areas().size()) : 0);
            case EVIDENCE -> 2;
            case LEGACY -> 1;
        };
    }

    int reservation(Mode mode) {
        return switch (mode) {
            case SOURCE -> repositoryBudget().micros;
            case EVIDENCE -> PilotReviewWorker.RESERVATION;
            case LEGACY -> codexSnapshot == null ? PilotReviewWorker.RESERVATION : CodexReadiness.RESERVATION;
        };
    }

    static boolean validSpecialist(String value) {
        return value != null && value.length() <= 48 && value.matches("[a-z][a-z0-9]*(?:-[a-z0-9]+)*");
    }

    boolean bound() {
        return validSpecialist(specialistId) && ReviewJson.validId(releaseId) && bindingRevision > 0
                && ReviewJson.validId(tenantId) && ReviewJson.validId(customerId) && ReviewJson.validId(deploymentId)
                && ReviewJson.validId(connectionId) && ReviewJson.validId(bindingId)
                && applicationSubject != null && !applicationSubject.isBlank()
                && applicationSubject.length() <= 255;
    }

    boolean matches(ReviewGrants.Grant grant) {
        return bound() && specialistId.equals(grant.specialistId()) && releaseId.equals(grant.specialistReleaseId())
                && grant.bindingRevision() != null && bindingRevision == grant.bindingRevision()
                && bindingId.equals(grant.bindingId()) && applicationSubject.equals(grant.applicationSubject())
                && supports(grant.mode());
    }

    // Freeze the reviewed recipient independently of the owner's per-run selection.
    String authority() {
        if (!bound()) throw ReviewJson.denied();
        return recipientHash(releaseId,bindingRevision);
    }

    String archivedFixedRecipient() {
        if (!adaptive() || !ReviewJson.validId(archivedFixedRelease) || archivedFixedRelease.equals(releaseId)
                || archivedFixedRevision<1 || archivedFixedRevision>=bindingRevision) return null;
        return recipientHash(archivedFixedRelease,archivedFixedRevision);
    }

    private String recipientHash(String release,long revision) {
        return ReviewJson.hash(ReviewJson.json(List.of("external-specialist-v2", tenantId, customerId,
                deploymentId, release, connectionId, bindingId, revision, applicationSubject, specialistId)));
    }

    // This pilot has one dedicated connection and one issuer per direction, never a shared catalog key.
    boolean ready() {
        return enabled && bound() && ReviewJson.validId(runtimeKeyId) && ReviewJson.validId(workerKeyId)
                && !runtimeKeyId.equals(workerKeyId) && secret(mcpKey) && secret(runtimeSecret) && secret(workerSecret)
                && !mcpKey.equals(runtimeSecret) && !mcpKey.equals(workerSecret) && !runtimeSecret.equals(workerSecret)
                && runtimeOrigin != null && "https".equals(runtimeOrigin.getScheme()) && runtimeOrigin.getHost() != null
                && runtimeOrigin.getRawUserInfo() == null && runtimeOrigin.getRawQuery() == null
                && runtimeOrigin.getRawFragment() == null && runtimeOrigin.getRawPath().isEmpty();
    }

    private boolean secret(String value) {
        return value != null && !value.isBlank() && value.equals(value.strip()) && value.length() >= 32
                && !value.equals(ordinaryKey == null ? "" : ordinaryKey.strip());
    }

    public boolean ownerReady() {
        return ownerEnabled && !openaiEnabled && (!pilot() || pilotConfigured()) && ready()
                && backendSecret(backendApiKey) && backendSecret(assertionSigningKey)
                && !backendApiKey.equals(assertionSigningKey)
                && issuer != null && !issuer.isBlank() && audience != null && !audience.isBlank();
    }

    private boolean backendSecret(String value) {
        return secret(value) && value.matches("[!-~]{32,512}") && !value.equals(mcpKey)
                && !value.equals(workerSecret) && !value.equals(runtimeSecret);
    }

    public boolean reviewConnection(String key) {
        return ready() && key != null && MessageDigest.isEqual(mcpKey.getBytes(StandardCharsets.UTF_8),
                key.getBytes(StandardCharsets.UTF_8));
    }

    URI eventUri() {
        return runtimeOrigin.resolve("/api/worker-runs/v1/bindings/" + bindingId + "/events");
    }
}
