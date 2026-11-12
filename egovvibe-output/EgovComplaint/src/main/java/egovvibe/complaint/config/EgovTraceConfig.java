package egovvibe.complaint.config;

import org.egovframe.rte.fdl.cmmn.trace.LeaveaTrace;
import org.egovframe.rte.fdl.cmmn.trace.handler.DefaultTraceHandler;
import org.egovframe.rte.fdl.cmmn.trace.handler.TraceHandler;
import org.egovframe.rte.fdl.cmmn.trace.manager.DefaultTraceHandleManager;
import org.egovframe.rte.fdl.cmmn.trace.manager.TraceHandlerService;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * eGovFrame 실행환경 추적(AOP) 빈 — 기존 XML(context-aspect.xml) 정의를 Java Config로 이관.
 * EgovAbstractServiceImpl 의 leaveaTrace 주입을 충족한다.
 */
@Configuration
public class EgovTraceConfig {

    @Bean("traceInfoService")
    public DefaultTraceHandleManager traceInfoService() {
        DefaultTraceHandleManager manager = new DefaultTraceHandleManager();
        manager.setPatterns(new String[] { "**" });
        manager.setHandlers(new TraceHandler[] { new DefaultTraceHandler() });
        return manager;
    }

    @Bean("leaveaTrace")
    public LeaveaTrace leaveaTrace() {
        LeaveaTrace leaveaTrace = new LeaveaTrace();
        leaveaTrace.setTraceHandlerServices(new TraceHandlerService[] { traceInfoService() });
        return leaveaTrace;
    }
}
