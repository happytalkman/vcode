package egovframework.msa.welfare.service;

import java.util.List;

public interface EgovWelfareOrderMsaService {
    String insertWelfareOrder(WelfareOrderDto dto) throws Exception;
    void updateWelfareOrder(WelfareOrderDto dto) throws Exception;
    void deleteWelfareOrder(WelfareOrderDto dto) throws Exception;
    WelfareOrderDto selectWelfareOrder(WelfareOrderDto dto) throws Exception;
    List<WelfareOrderDto> selectWelfareOrderList(WelfareOrderDto searchDto) throws Exception;
    int selectWelfareOrderListTotCnt(WelfareOrderDto searchDto);
}
