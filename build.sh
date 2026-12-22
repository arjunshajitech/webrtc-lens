#!/usr/bin/env bash
# Builds the Docker image for the website.
#   ./build.sh          -> webrtc-lens:latest
#   ./build.sh 1.0.0    -> webrtc-lens:1.0.0 and webrtc-lens:latest
#   IMAGE=user/webrtc-lens ./build.sh 1.0.0   -> uses another image name
set -euo pipefail
cd "$(dirname "$0")"

IMAGE="${IMAGE:-webrtc-lens}"
TAG="${1:-latest}"

docker build -t "$IMAGE:$TAG" -t "$IMAGE:latest" .

echo
echo "Built $IMAGE:$TAG"
echo "Run it:  docker run -d --name webrtc-lens --restart unless-stopped -p 8080:8080 $IMAGE:$TAG"
