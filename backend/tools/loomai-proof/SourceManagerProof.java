package com.ai.fabric.runtime.worker;

import ai.fabric.execution.gateway.*;
import ai.fabric.execution.specialist.*;
import ai.fabric.execution.state.*;
import ai.fabric.intent.action.*;
import ai.fabric.intent.action.invocation.*;
import ai.fabric.intent.orchestration.OrchestrationContext;
import ai.fabric.intent.orchestration.pipeline.steps.OrchestrationPolicyResolutionStep;
import com.ai.fabric.budget.ProviderBudgetLedger.*;
import com.ai.fabric.runtime.auth.*;
import com.ai.fabric.runtime.budget.*;
import com.ai.fabric.runtime.mcp.RuntimeManagedMcpExecutor;
import com.ai.fabric.runtime.workflow.WorkflowAssistanceBundle;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import javax.sql.DataSource;
import org.h2.jdbcx.JdbcDataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.web.server.ResponseStatusException;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Test-classpath only. Adapted from LoomAI's WorkerJourneyTest. Scripted choices, real runtime journal. */
public class SourceManagerProof {
    private final ObjectMapper mapper = new ObjectMapper();
    private final JdbcDataSource db = new JdbcDataSource();
    private final WorkflowAssistanceBundle bundle = mock(WorkflowAssistanceBundle.class);
    private final ObjectNode binding = mapper.createObjectNode().put("bindingId","private")
        .put("applicationSubject","test-service").put("maxCalls",12).put("maxSteers",2)
        .put("startAction","start").put("steerAction","steer").put("statusAction","status").put("cancelAction","cancel")
        .put("maxEvents",20).put("maxEventBytes",8192).put("retentionSeconds",300).put("gapSeconds",5)
        .put("maxTokens",10000).put("maxCostMicros",10000);
    private final ObjectNode input = mapper.createObjectNode().put("bindingRef","private")
        .put("reviewGrantRef","grant").put("snapshotRef","snapshot").put("objective","Review source readiness with two follow-ups.");
    private final AtomicReference<GoalExecutionRequest> goal = new AtomicReference<>();
    private final AIExecutionGateway gateway = mock(DurableAIExecutionGateway.class);
    private final DurableExecutionRepository records = mock(JdbcDurableExecutionRepository.class);
    private final DurableExecutionRecord record = mock(DurableExecutionRecord.class);
    private final RuntimeBudgetBindingService budget = mock(RuntimeBudgetBindingService.class);
    private final SpecialistId specialist = SpecialistId.of("workflow-review","1");
    private final SpecialistRegistry specialists = mock(SpecialistRegistry.class);
    private final AIActionRegistry registry = mock(AIActionRegistry.class);
    private final OrchestrationPolicyResolutionStep policies = mock(OrchestrationPolicyResolutionStep.class);
    private final SpecialistCapabilityResolver capabilities = mock(SpecialistCapabilityResolver.class);
    private final Instant deadline = Instant.now().plusSeconds(1800);
    private final RuntimeResolvedIdentity owner = RuntimeResolvedIdentity.builder().authContext(RuntimeAuthContext.builder()
        .tenantId("tenant").customerId("customer").deploymentId("deployment").subjectId("test-service").issuer("issuer")
        .subjectType(RuntimeAuthSubjectType.TRUSTED_BACKEND).authMode(RuntimeAuthMode.PRIVATE_RUNTIME_BACKEND_MEDIATED)
        .callerType(RuntimeAuthCallerType.TRUSTED_BACKEND).expiresAt(deadline).grantedScopes(List.of("worker:start","action:status","action:cancel"))
        .build()).build();
    private WorkerRuntime runtime;

    @SuppressWarnings("unchecked")
    private static <T> ObjectProvider<T> provide(T instance) {
        ObjectProvider<T> result = mock(ObjectProvider.class);
        when(result.getObject()).thenReturn(instance);
        when(result.getIfAvailable()).thenReturn(instance);
        return result;
    }

    private WorkerRuntime open() {
        var env = new MockEnvironment().withProperty("AI_FABRIC_RUNTIME_TENANT_ID","tenant")
            .withProperty("AI_FABRIC_RUNTIME_CUSTOMER_ID","customer").withProperty("AI_FABRIC_RUNTIME_DEPLOYMENT_ID","deployment")
            .withProperty("PLATFORM_DEPLOYMENT_VERSION_ID","v1").withProperty("LOOMAI_WORKER_EVENT_SECRET","e".repeat(32))
            .withProperty("LOOMAI_WORKER_DELIVERY_SECRET","d".repeat(32));
        var security = new DurableExecutionSecurity(mapper,"worker-restart-encryption-secret-0001","worker-restart-fingerprint-secret-0001");
        return new WorkerRuntime(bundle,mapper,env,provide((DataSource) db),provide(records),provide(security),
            provide(gateway),provide(budget),provide(new RuntimeBudgetTurnScopes(budget)),provide(registry),
            provide(specialists),provide(mock(RuntimeManagedMcpExecutor.class)),provide(policies),provide(capabilities));
    }

    private ActionContext action(int step) {
        var ctx = mock(ActionContext.class);
        var orchestration = mock(OrchestrationContext.class);
        when(ctx.orchestrationContext()).thenReturn(orchestration);
        when(orchestration.getWorkflowOperationId()).thenReturn("run:step:" + step);
        return ctx;
    }

    private void segment(int n, boolean pending, AIExecutionStatus status, Consumer<WorkerSession> actions) {
        var claim = new GoalExecutionClaim("run",goal.get().authorityReference(),"lease-" + n,deadline,1,false,true);
        when(record.leaseOwner()).thenReturn(claim.leaseOwner());
        var result = runtime.executeSegment(claim,goal.get().request(),request -> {
            actions.accept(WorkerRuntime.current());
            return new AIExecutionResult<>("run",specialist,status,
                status == AIExecutionStatus.SUCCEEDED ? Map.of("answer", "The requested evidence is present.") : null,
                List.of(),Map.of(),status == AIExecutionStatus.FAILED
                    ? new AIExecutionFailure("WORKER_START_REJECTED","Start rejected.",false) : null,Instant.now(),Instant.now());
        });
        assertThat(WorkerRuntime.current()).isNull();
        assertThat(runtime.beforeExternalCommit(claim,result)).isEqualTo(pending);
    }

    private void withStartedWorker(Runnable journey, String[] params) {
        when(registry.findMetadata(anyString())).thenReturn(Optional.of(AIActionMetaData.builder().name("test").build()));
        db.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1");
        var grant = mapper.createObjectNode().put("expiresAt",deadline.toEpochMilli());
        grant.putArray("evidenceScope").add(params[2]).add(params[3]);
        var scope = new Scope("customer","deployment","target","staging","test","none");
        var limits = new Limits(1,10000,1000000);
        var approval = new Approval("test",scope,limits,deadline);
        when(budget.scope()).thenReturn(scope);
        when(budget.requireActive()).thenReturn(new Snapshot(approval,0,0,new Usage(0,0,0),false,null,limits));
        when(budget.recordVerifiedWorkerIngress(owner)).thenReturn(new ChatReceipt(UUID.randomUUID(),1,true));
        when(records.supportsExternalGoals()).thenReturn(true);
        when(records.findById("run")).thenReturn(Optional.of(record));
        when(record.externalGoal()).thenReturn(true);
        when(record.status()).thenReturn(ExecutionHandleStatus.RUNNING);
        when(record.leaseUntil()).thenReturn(deadline);
        when(record.deadline()).thenReturn(deadline);
        when(record.attemptCount()).thenReturn(1);
        when(bundle.externalWorker()).thenReturn(true);
        when(bundle.worker()).thenReturn(binding);
        when(bundle.contentHash()).thenReturn("artifact");
        var configuration = mapper.createObjectNode();
        configuration.putObject("goal").put("maxElapsedSeconds",300);
        when(bundle.content()).thenReturn(configuration);
        when(bundle.workerProfile()).thenReturn(new WorkflowAssistanceBundle.Profile("review","review",specialist,
            Set.of("action:status","action:cancel"),Set.of("start","steer","status","cancel","worker_record_proposal"),List.of()));
        when(gateway.submitGoal(any())).thenAnswer(call -> {
            GoalExecutionRequest request = call.getArgument(0);
            goal.set(request);
            assertThat(runtime.prepareSubmission(request)).isEqualTo(request.request());
            return new ExecutionHandle("run",ExecutionDurability.values()[0],ExecutionHandleStatus.QUEUED,deadline,deadline,null);
        });
        try (var ignored = mockConstruction(WorkerChannel.class,(channel,c) -> when(channel.authorize(any())).thenReturn(grant))) {
            runtime = open();
            var started = runtime.start(owner,"key",input);
            assertThat(started.path("runId").asText()).isEqualTo("run");
            assertThat(runtime.start(owner,"key",input)).isEqualTo(started);
            assertThatThrownBy(() -> runtime.start(owner,"key",input.deepCopy().put("objective","Other")))
                .isInstanceOf(ResponseStatusException.class);
            when(record.goalAuthorityReference()).thenReturn(goal.get().authorityReference());
            journey.run();
        } finally { if (runtime != null) runtime.stop(); }
    }


    private final java.io.BufferedReader inputPipe = new java.io.BufferedReader(new java.io.InputStreamReader(System.in));
    private JsonNode readFrame() {
        try {return mapper.readTree(inputPipe.readLine());}
        catch (java.io.IOException e) {throw new IllegalStateException(e);}
    }

    private ActionResult exchange(String id, Map<String,Object> args) {
        System.out.println("COMMAND "+mapper.valueToTree(args));
        System.out.flush();
        Map<String,Object> receipt = mapper.convertValue(readFrame(), Map.class);
        return ActionResult.builder().success(true)
            .data(ActionPayload.object(Map.of("toolResult",Map.of("structuredContent",receipt)))).build();
    }

    private void proof(String[] params) {
        input.put("reviewGrantRef",params[0]).put("snapshotRef",params[1]);
        withStartedWorker(()->{
            segment(1,false,AIExecutionStatus.WAITING_EXTERNAL,session ->
                session.execute("start",ActionAccessMode.WRITE_ONLY,Map.of("instruction","Overview"),action(1),this::exchange));
            for(int i=0; i<2; i++) {
                runtime.stop();
                runtime = open();
                var event = (ObjectNode) readFrame();
                assertThat(runtime.event(event).path("disposition").asText()).isEqualTo("stored");
                int step = i+2;
                segment(step,false,AIExecutionStatus.WAITING_EXTERNAL,session->{
                    var observation = mapper.valueToTree(session.directiveContext()).at("/untrustedWorkerObservations/0");
                    assertThat(observation.path("text").asText()).contains(step==2 ? "Late limit" : "Bound the notification query");
                    var file = observation.at("/evidenceRefs/0").asText();
                    session.propose(Map.of("status",step==2?"provisional":"revised",
                        "summary",step==2?"Check notification volume":"Apply query limit",
                        "evidenceRefs",List.of(file)),action(step*2));
                    session.execute("steer",ActionAccessMode.WRITE_ONLY,Map.of("instruction",step==2?"PERFORMANCE":"RELIABILITY",
                        "evidenceRefs",List.of(file)),action(step*2+1),this::exchange);
                });
            }
            runtime.event((ObjectNode) readFrame());
            runtime.event((ObjectNode) readFrame());
            segment(4,false,AIExecutionStatus.SUCCEEDED,session->{
                assertThat(session.directiveContext().toString()).contains("RELIABILITY");
                session.execute("status",ActionAccessMode.READ,Map.of(),action(10),this::exchange);
                assertThat(session.directiveContext()).containsEntry("coverageReconciled",true);
                assertThat(session.directiveContext().get("findings").toString()).contains("Apply query limit");
            });
            when(record.status()).thenReturn(ExecutionHandleStatus.SUCCEEDED);
            when(record.terminal()).thenReturn(true);
            runtime.executionUpdated(new ExecutionSnapshot(new ExecutionHandle("run",ExecutionDurability.values()[0],
                ExecutionHandleStatus.SUCCEEDED,deadline,deadline,null),null),goal.get().authorityReference());
            var events = runtime.view("run","").path("events");
            assertThat(events.get(events.size()-1).path("status").asText()).isEqualTo("completed");
            System.out.println("TIMELINE "+events);
            System.out.flush();
        },params);
    }
    public static void main(String[] args) {new SourceManagerProof().proof(args);}
}
