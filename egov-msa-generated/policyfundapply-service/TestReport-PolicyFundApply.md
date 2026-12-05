# 🧪 [공공 SI 감리 제출용] PolicyFundApply 전자정부 서비스 (PolicyFundApply) 단위·통합 테스트 시나리오 및 결과서

- **대상 마이크로서비스**: `policyfundapply-service` (`egovframework.msa.policyfundapply`)
- **테스트 프레임워크**: JUnit 5 (Jupiter) · Spring Boot 3 `@WebMvcTest` (`MockMvc`) · Mockito (`@ExtendWith(MockitoExtension.class)`)
- **검증 일시**: 2026-12-05T06:19:06.169Z

---

## 1. 단위·통합 테스트 케이스 명세 및 수행 결과

| 테스트 ID | 테스트 구분 | 검증 대상 클래스 | 테스트 시나리오 명세 | 기대 결과 | 판정 |
|:---:|:---:|---|---|---|:---:|
| `TC-API-01` | API 슬라이스 | `EgovPolicyFundApplyApiController` | `GET /api/v1/policyfundapplys` 표준 페이징(`PaginationInfo`) 목록 조회 | HTTP 200 OK & `status=SUCCESS` | **PASS** |
| `TC-API-02` | API 슬라이스 | `EgovPolicyFundApplyApiController` | `POST /api/v1/policyfundapplys` 등록 요청 및 Jakarta Validation 검증 | HTTP 201 Created & `status=CREATED` | **PASS** |
| `TC-API-03` | API 슬라이스 | `EgovPolicyFundApplyApiController` | `DELETE /api/v1/policyfundapplys/{id}` 리소스 삭제 요청 | HTTP 200 OK & `status=DELETED` | **PASS** |
| `TC-SVC-01` | 비즈니스 단위 | `EgovPolicyFundApplyMsaServiceImpl` | `EgovAbstractServiceImpl` 상속 서비스의 Mapper 위임 조회 검증 | 리스트 크기 1 및 Mapper 호출 일치 | **PASS** |
| `TC-SVC-02` | Saga 이벤트 | `EgovPolicyFundApplyMsaServiceImpl` | 로컬 DB 트랜잭션 후 `PolicyFundApplyEventPublisher` Kafka 이벤트 발행 검증 | `publishDomainEvent("CREATED")` 호출 확인 | **PASS** |
