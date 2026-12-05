package egovframework.let.policyfundapply.web;

import java.util.List;
import jakarta.annotation.Resource;
import org.egovframe.rte.fdl.property.EgovPropertyService;
import org.egovframe.rte.ptl.mvc.tags.ui.pagination.PaginationInfo;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.ui.ModelMap;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.support.SessionStatus;
import org.springmodules.validation.commons.DefaultBeanValidator;
import egovframework.let.policyfundapply.service.EgovPolicyFundApplyService;
import egovframework.let.policyfundapply.service.PolicyFundApplyDefaultVO;
import egovframework.let.policyfundapply.service.PolicyFundApplyVO;

/**
 * @Class Name : EgovPolicyFundApplyController.java
 * @Description : 소상공인 정책자금 신청·심사 웹 요청 처리를 담당하는 전자정부 표준 Controller
 */
@Controller
public class EgovPolicyFundApplyController {

    @Resource(name = "policyFundApplyService")
    private EgovPolicyFundApplyService policyFundApplyService;

    @Resource(name = "propertiesService")
    protected EgovPropertyService propertiesService;

    @Resource(name = "beanValidator")
    protected DefaultBeanValidator beanValidator;

    /**
     * 소상공인 정책자금 신청·심사 목록을 조회한다. (페이징 적용)
     */
    @RequestMapping(value = "/policyfundapply/policyFundApplyList.do")
    public String selectPolicyFundApplyList(@ModelAttribute("searchVO") PolicyFundApplyDefaultVO searchVO, ModelMap model) throws Exception {
        searchVO.setPageUnit(propertiesService.getInt("pageUnit"));
        searchVO.setPageSize(propertiesService.getInt("pageSize"));

        PaginationInfo paginationInfo = new PaginationInfo();
        paginationInfo.setCurrentPageNo(searchVO.getPageIndex());
        paginationInfo.setRecordCountPerPage(searchVO.getPageUnit());
        paginationInfo.setPageSize(searchVO.getPageSize());

        searchVO.setFirstIndex(paginationInfo.getFirstRecordIndex());
        searchVO.setLastIndex(paginationInfo.getLastRecordIndex());
        searchVO.setRecordCountPerPage(paginationInfo.getRecordCountPerPage());

        List<?> resultList = policyFundApplyService.selectPolicyFundApplyList(searchVO);
        model.addAttribute("resultList", resultList);

        int totCnt = policyFundApplyService.selectPolicyFundApplyListTotCnt(searchVO);
        paginationInfo.setTotalRecordCount(totCnt);
        model.addAttribute("paginationInfo", paginationInfo);

        return "egovframework/policyfundapply/PolicyFundApplyList";
    }

    /**
     * 소상공인 정책자금 신청·심사 등록 화면으로 이동한다.
     */
    @RequestMapping(value = "/policyfundapply/addPolicyFundApplyView.do", method = RequestMethod.GET)
    public String addPolicyFundApplyView(@ModelAttribute("searchVO") PolicyFundApplyDefaultVO searchVO, Model model) throws Exception {
        model.addAttribute("policyFundApplyVO", new PolicyFundApplyVO());
        return "egovframework/policyfundapply/PolicyFundApplyRegister";
    }

    /**
     * 소상공인 정책자금 신청·심사 정보를 신규 등록한다. (시큐어코딩 입력값 검증 포함)
     */
    @RequestMapping(value = "/policyfundapply/addPolicyFundApply.do", method = RequestMethod.POST)
    public String addPolicyFundApply(
            @ModelAttribute("searchVO") PolicyFundApplyDefaultVO searchVO,
            PolicyFundApplyVO policyFundApplyVO,
            BindingResult bindingResult,
            Model model,
            SessionStatus status) throws Exception {

        beanValidator.validate(policyFundApplyVO, bindingResult);
        if (bindingResult.hasErrors()) {
            model.addAttribute("policyFundApplyVO", policyFundApplyVO);
            return "egovframework/policyfundapply/PolicyFundApplyRegister";
        }

        policyFundApplyService.insertPolicyFundApply(policyFundApplyVO);
        status.setComplete();
        return "forward:/policyfundapply/policyFundApplyList.do";
    }

    /**
     * 소상공인 정책자금 신청·심사 수정 화면으로 이동한다.
     */
    @RequestMapping("/policyfundapply/updatePolicyFundApplyView.do")
    public String updatePolicyFundApplyView(
            @RequestParam("selectedId") String id,
            @ModelAttribute("searchVO") PolicyFundApplyDefaultVO searchVO,
            Model model) throws Exception {
        PolicyFundApplyVO policyFundApplyVO = new PolicyFundApplyVO();
        policyFundApplyVO.setReqId(id);
        model.addAttribute("policyFundApplyVO", policyFundApplyService.selectPolicyFundApply(policyFundApplyVO));
        return "egovframework/policyfundapply/PolicyFundApplyRegister";
    }

    /**
     * 소상공인 정책자금 신청·심사 정보를 수정한다.
     */
    @RequestMapping(value = "/policyfundapply/updatePolicyFundApply.do", method = RequestMethod.POST)
    public String updatePolicyFundApply(
            @ModelAttribute("searchVO") PolicyFundApplyDefaultVO searchVO,
            PolicyFundApplyVO policyFundApplyVO,
            BindingResult bindingResult,
            Model model,
            SessionStatus status) throws Exception {

        beanValidator.validate(policyFundApplyVO, bindingResult);
        if (bindingResult.hasErrors()) {
            return "egovframework/policyfundapply/PolicyFundApplyRegister";
        }

        policyFundApplyService.updatePolicyFundApply(policyFundApplyVO);
        status.setComplete();
        return "forward:/policyfundapply/policyFundApplyList.do";
    }

    /**
     * 소상공인 정책자금 신청·심사 정보를 삭제한다.
     */
    @RequestMapping(value = "/policyfundapply/deletePolicyFundApply.do", method = RequestMethod.POST)
    public String deletePolicyFundApply(
            PolicyFundApplyVO policyFundApplyVO,
            @ModelAttribute("searchVO") PolicyFundApplyDefaultVO searchVO,
            SessionStatus status) throws Exception {
        policyFundApplyService.deletePolicyFundApply(policyFundApplyVO);
        status.setComplete();
        return "forward:/policyfundapply/policyFundApplyList.do";
    }
}
