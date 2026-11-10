<%@ page contentType="text/html; charset=utf-8" pageEncoding="utf-8"%>
<%@ taglib prefix="c"      uri="http://java.sun.com/jsp/jstl/core" %>
<%@ taglib prefix="form"   uri="http://www.springframework.org/tags/form" %>
<%@ taglib prefix="ui"     uri="http://egovframework.gov/ctl/ui"%>
<%@ taglib prefix="spring" uri="http://www.springframework.org/tags"%>
<!DOCTYPE html>
<html lang="ko">
<head>
    <meta charset="utf-8"/>
    <title><c:out value="소상공인 정책자금 신청·심사 목록"/></title>
    <script type="text/javascript">
        function fn_egov_select(id) {
            document.listForm.selectedId.value = id;
            document.listForm.action = "<c:url value='/policyfundapply/updatePolicyFundApplyView.do'/>";
            document.listForm.submit();
        }
        function fn_egov_link_page(pageNo){
            document.listForm.pageIndex.value = pageNo;
            document.listForm.action = "<c:url value='/policyfundapply/policyFundApplyList.do'/>";
            document.listForm.submit();
        }
    </script>
</head>
<body>
    <form:form modelAttribute="searchVO" id="listForm" name="listForm" method="post">
        <input type="hidden" name="selectedId" />
        <h2><c:out value="소상공인 정책자금 신청·심사 목록"/></h2>
        <div class="search-box">
            <form:select path="searchCondition">
                <form:option value="0" label="신청번호" />
                <form:option value="1" label="신청자(대표자)명" />
            </form:select>
            <form:input path="searchKeyword" cssClass="txt"/>
            <button type="submit">조회</button>
        </div>
        <table border="1" summary="소상공인 정책자금 신청·심사 목록 테이블">
            <thead>
                <tr>
                    <th scope="col">신청번호</th>
                    <th scope="col">신청자(대표자)명</th>
                    <th scope="col">사업자/식별번호</th>
                    <th scope="col">신청제목</th>
                    <th scope="col">신청금액(원)</th>
                    <th scope="col">관할지역</th>
                    <th scope="col">처리상태</th>
                </tr>
            </thead>
            <tbody>
                <c:forEach var="result" items="${resultList}" varStatus="status">
                    <tr>
                        <td><a href="javascript:fn_egov_select('<c:out value="${result.reqId}"/>')"><c:out value="${result.reqId}"/></a></td>
                        <td><c:out value="${result.applicantNm}"/></td>
                        <td><c:out value="${result.bizRegNo}"/></td>
                        <td><c:out value="${result.title}"/></td>
                        <td><c:out value="${result.applyAmount}"/></td>
                        <td><c:out value="${result.regionCd}"/></td>
                        <td><c:out value="${result.statusCd}"/></td>
                    </tr>
                </c:forEach>
            </tbody>
        </table>
        <div id="paging">
            <ui:pagination paginationInfo="${paginationInfo}" type="image" jsFunction="fn_egov_link_page" />
            <form:hidden path="pageIndex" />
        </div>
    </form:form>
</body>
</html>
