#!/bin/bash

# ProdUS Docker Deployment Script - Production
# Deploys frontend + backend + Supabase database in PRODUCTION mode

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}================================${NC}"
echo -e "${BLUE}🐳 ProdUS Production Docker${NC}"
echo -e "${BLUE}================================${NC}"
echo ""

# Check if .env.production file exists
if [ ! -f ".env.production" ]; then
    echo -e "${RED}❌ .env.production file not found!${NC}"
    echo "Please create .env.production with your production Supabase credentials"
    exit 1
fi

# Copy production environment file
echo -e "${BLUE}Step 1/4:${NC} Setting up production environment..."
cp .env.production .env
echo -e "${GREEN}✓${NC} Production environment configured"

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo -e "${RED}❌ Docker is not running. Please start Docker first.${NC}"
    exit 1
fi

echo -e "${BLUE}Step 2/4:${NC} Building Docker images..."
docker-compose -f docker-compose.prod.yml build

echo -e "${BLUE}Step 3/4:${NC} Starting services..."
docker-compose -f docker-compose.prod.yml up -d

echo -e "${BLUE}Step 4/4:${NC} Waiting for services to be healthy..."

health_status() {
    local status
    if status=$(curl --disable --silent --noproxy '*' --max-time 3 \
        --output /dev/null --write-out '%{http_code}' "$1"); then
        echo "HTTP $status"
    else
        echo "curl error $?"
    fi
}

wait_for_services() {
    local attempt backend_status frontend_status attempts=12
    # Recheck both on every attempt: one may fail while the other starts.
    for ((attempt=1; attempt<=attempts; attempt++)); do
        backend_status=$(health_status http://localhost:8080/actuator/health)
        frontend_status=$(health_status http://localhost:3000)
        if [[ $backend_status == 'HTTP 200' && $frontend_status == 'HTTP 200' ]]; then
            echo -e "${GREEN}Backend and frontend are healthy${NC}"
            return 0
        fi
        if ((attempt < attempts)); then
            echo "Check $attempt/$attempts: backend $backend_status, frontend $frontend_status. Retrying in 5s..."
            sleep 5
        fi
    done

    if [[ $backend_status != 'HTTP 200' ]]; then
        echo "Backend health check failed after $attempts attempts: $backend_status" >&2
    fi
    if [[ $frontend_status != 'HTTP 200' ]]; then
        echo "Frontend health check failed after $attempts attempts: $frontend_status" >&2
    fi
    echo "Deployment not confirmed. Check docker-compose -f docker-compose.prod.yml logs." >&2
    return 1
}

wait_for_services || exit 1

echo ""
echo -e "${GREEN}🎉 Production Deployment completed!${NC}"
echo ""
echo -e "${BLUE}Services:${NC}"
echo -e "  Frontend: ${GREEN}http://localhost:3000${NC}"
echo -e "  Backend:  ${GREEN}http://localhost:8080${NC}"
echo ""
echo -e "${BLUE}Production Features:${NC}"
echo -e "  🔐 Supabase Authentication: ${GREEN}Enabled${NC}"
echo -e "  🧪 Mock User Tester:        ${RED}Disabled${NC}"
echo -e "  🐛 Debug Mode:              ${RED}Disabled${NC}"
echo -e "  🏗️  Spring Profile:          ${GREEN}prod${NC}"
echo ""
echo -e "${BLUE}Useful commands:${NC}"
echo -e "  View logs:    ${YELLOW}docker-compose -f docker-compose.prod.yml logs -f${NC}"
echo -e "  Stop services: ${YELLOW}docker-compose -f docker-compose.prod.yml down${NC}"
echo -e "  Restart:      ${YELLOW}docker-compose -f docker-compose.prod.yml restart${NC}"
echo ""
