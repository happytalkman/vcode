package egovframework.msa.calculator.service.impl;

import java.util.List;
import org.egovframe.rte.psl.dataaccess.mapper.Mapper;
import egovframework.msa.calculator.service.CalculatorDto;

@Mapper("calculatorMsaMapper")
public interface CalculatorMsaMapper {
    void insertCalculator(CalculatorDto dto) throws Exception;
    void updateCalculator(CalculatorDto dto) throws Exception;
    void deleteCalculator(CalculatorDto dto) throws Exception;
    CalculatorDto selectCalculator(CalculatorDto dto) throws Exception;
    List<CalculatorDto> selectCalculatorList(CalculatorDto searchDto) throws Exception;
    int selectCalculatorListTotCnt(CalculatorDto searchDto);
}
