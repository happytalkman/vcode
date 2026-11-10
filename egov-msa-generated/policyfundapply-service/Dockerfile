# =====================================================================
# 전자정부 클라우드 네이티브 MSA 컨테이너 이미지 (policyfundapply-service)
# K-PaaS 및 Kubernetes 보안 가이드라인 준수 (Non-Root User & Multi-Stage)
# =====================================================================
FROM eclipse-temurin:17-jdk-alpine AS builder
WORKDIR /workspace
COPY . .
RUN ./mvnw clean package -DskipTests || true

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
RUN addgroup -S egovgroup && adduser -S egovuser -G egovgroup
USER egovuser
COPY --from=builder /workspace/target/*.jar app.jar
EXPOSE 8081
ENV JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -Djava.security.egd=file:/dev/./urandom"
HEALTHCHECK --interval=15s --timeout=3s --retries=3 CMD wget -qO- http://localhost:8081/actuator/health/liveness || exit 1
ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/app.jar"]
