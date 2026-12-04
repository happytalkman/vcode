package egovvibe.notice.web;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import jakarta.annotation.Resource;
import jakarta.validation.Valid;

import org.egovframe.rte.fdl.cmmn.exception.EgovBizException;
import org.egovframe.rte.ptl.mvc.tags.ui.pagination.PaginationInfo;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import egovvibe.notice.service.EgovNoticeService;
import egovvibe.notice.vo.EgovNoticeSearchVO;
import egovvibe.notice.vo.EgovNoticeVO;

@RestController
@RequestMapping("/notice")
public class EgovNoticeController {

    @Resource(name = "egovNoticeService")
    private EgovNoticeService service;

    @GetMapping("/list")
    public Map<String, Object> selectList(EgovNoticeSearchVO searchVO) throws Exception {
        Map<String, Object> result = new HashMap<>();
        PaginationInfo paginationInfo = new PaginationInfo();
        paginationInfo.setCurrentPageNo(searchVO.getPageIndex());
        paginationInfo.setRecordCountPerPage(searchVO.getPageUnit());
        paginationInfo.setPageSize(searchVO.getPageSize());
        searchVO.setFirstIndex(paginationInfo.getFirstRecordIndex());
        searchVO.setRecordCountPerPage(paginationInfo.getRecordCountPerPage());
        List<EgovNoticeVO> list = service.selectNoticeList(searchVO);
        result.put("list", list);
        int totalCount = service.selectNoticeListTotalCount(searchVO);
        paginationInfo.setTotalRecordCount(totalCount);
        result.put("totalCount", totalCount);
        result.put("paginationInfo", paginationInfo);
        return result;
    }

    @GetMapping("/detail")
    public Map<String, Object> selectDetail(@RequestParam Long id) throws Exception {
        Map<String, Object> result = new HashMap<>();
        result.put("vo", service.selectNotice(id));
        return result;
    }

    @PostMapping("/register")
    public Map<String, Object> register(@Valid EgovNoticeVO vo) throws Exception {
        Map<String, Object> result = new HashMap<>();
        service.insertNotice(vo);
        result.put("result", "success");
        return result;
    }

    @PostMapping("/update")
    public Map<String, Object> update(@Valid EgovNoticeVO vo) throws Exception {
        Map<String, Object> result = new HashMap<>();
        service.updateNotice(vo);
        result.put("result", "success");
        return result;
    }

    @PostMapping("/delete")
    public Map<String, Object> delete(@RequestParam Long id) throws Exception {
        Map<String, Object> result = new HashMap<>();
        service.deleteNotice(id);
        result.put("result", "success");
        return result;
    }

    @PostMapping("/approve")
    public Map<String, Object> approve(@RequestParam Long id, @RequestParam String approverId) throws Exception {
        Map<String, Object> result = new HashMap<>();
        service.approveNotice(id, approverId);
        result.put("result", "success");
        return result;
    }

    @PostMapping("/reject")
    public Map<String, Object> reject(@RequestParam Long id, @RequestParam String approverId,
            @RequestParam String rejectReason) throws Exception {
        Map<String, Object> result = new HashMap<>();
        service.rejectNotice(id, approverId, rejectReason);
        result.put("result", "success");
        return result;
    }
    @GetMapping("/stats")
    public Map<String, Object> stats() throws Exception {
        Map<String, Object> result = new HashMap<>();
        result.put("stats", service.selectNoticeStats());
        return result;
    }

    @ExceptionHandler(EgovBizException.class)
    public Map<String, Object> handleBizException(EgovBizException e) {
        Map<String, Object> result = new HashMap<>();
        result.put("result", "fail");
        result.put("message", e.getMessage());
        return result;
    }
}
