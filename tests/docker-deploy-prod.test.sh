#!/bin/bash
# Run with bash tests/docker-deploy-prod.test.sh. No Docker, network or real .env.
set -eu

script="$(cd "$(dirname "$0")/.." && pwd)/docker-deploy-prod.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
ln -s /bin/cp "$tmp/bin/cp"

run_case() {
    local name=$1 backend=$2 frontend=$3 expected=$4 expected_message=$5
    local dir="$tmp/$name" status
    mkdir "$dir"
    touch "$dir/.env.production"

    set +e
    (
        cd "$dir" || exit 2
        # Restrict PATH so a missed stub cannot reach a real service.
        PATH="$tmp/bin"
        docker() { :; }
        docker-compose() { :; }
        sleep() { :; }
        curl() {
            local service response
            case "${!#}" in
                http://localhost:8080/actuator/health) service=backend; response=$backend ;;
                http://localhost:3000) service=frontend; response=$frontend ;;
                *) return 2 ;;
            esac
            if [[ $response == retry || $response == regress ]]; then
                if [[ $response == retry && -f $service.calls || $response == regress && ! -f $service.calls ]]; then
                    response=200
                else
                    response=503
                fi
            fi
            echo "$response" >> "$service.calls"
            # A timeout can occur after the response headers arrive.
            if [[ $response == timeout ]]; then printf '200'; return 28; fi
            printf '%s' "$response"
            # Emulate curl --fail as well as ordinary HTTP status reporting.
            if [[ $response == 5* && " $* " == *" -f "* ]]; then return 22; fi
            return 0
        }
        source "$script"
    ) > "$dir/output" 2>&1
    status=$?
    set -e

    if [[ $status -ne $expected || ! -s $dir/backend.calls || ! -s $dir/frontend.calls ]] ||
        ! grep -Fq "$expected_message" "$dir/output" ||
        { [[ $expected -ne 0 ]] && grep -Fq 'Production Deployment completed!' "$dir/output"; }; then
        echo "FAIL: $name (exit $status, expected $expected)" >&2
        cat "$dir/output" >&2
        exit 1
    fi
    echo "PASS: $name"
}

run_case healthy 200 200 0 'Production Deployment completed!'
run_case backend-unhealthy 503 200 1 'Backend health check failed'
[[ $(wc -l < "$tmp/backend-unhealthy/backend.calls") -eq 12 ]]
run_case frontend-unhealthy 200 503 1 'Frontend health check failed'
run_case both-unhealthy 503 503 1 'Frontend health check failed'
grep -Fq 'Backend health check failed' "$tmp/both-unhealthy/output"
run_case timeout timeout 200 1 'Backend health check failed'
grep -Fq 'curl error 28' "$tmp/timeout/output"
run_case redirect 200 302 1 'Frontend health check failed'
run_case never-healthy-together regress retry 1 'Backend health check failed'
run_case delayed-start 200 retry 0 'Production Deployment completed!'
grep -Fxq '503' "$tmp/delayed-start/frontend.calls"
grep -Fxq '200' "$tmp/delayed-start/frontend.calls"
