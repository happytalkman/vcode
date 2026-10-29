package egovframework.msa.welfare.service.impl;

import java.util.List;
import org.egovframe.rte.psl.dataaccess.mapper.Mapper;
import egovframework.msa.welfare.service.WelfareOrderDto;

@Mapper("welfareOrderMsaMapper")
public interface WelfareOrderMsaMapper {
    void insertWelfareOrder(WelfareOrderDto dto) throws Exception;
    void updateWelfareOrder(WelfareOrderDto dto) throws Exception;
    void deleteWelfareOrder(WelfareOrderDto dto) throws Exception;
    WelfareOrderDto selectWelfareOrder(WelfareOrderDto dto) throws Exception;
    List<WelfareOrderDto> selectWelfareOrderList(WelfareOrderDto searchDto) throws Exception;
    int selectWelfareOrderListTotCnt(WelfareOrderDto searchDto);
}
