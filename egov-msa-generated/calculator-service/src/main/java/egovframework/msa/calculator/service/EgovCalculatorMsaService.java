package egovframework.msa.calculator.service;

import java.util.List;

public interface EgovCalculatorMsaService {
    String insertCalculator(CalculatorDto dto) throws Exception;
    void updateCalculator(CalculatorDto dto) throws Exception;
    void deleteCalculator(CalculatorDto dto) throws Exception;
    CalculatorDto selectCalculator(CalculatorDto dto) throws Exception;
    List<CalculatorDto> selectCalculatorList(CalculatorDto searchDto) throws Exception;
    int selectCalculatorListTotCnt(CalculatorDto searchDto);

    /**
     * 공학용 계산기 연산 수행 (덧셈, 뺄셈, 곱셈, 나눗셈, 제곱, 제곱근, 삼각함수 등)
     */
    CalculatorDto calculateCalculator(CalculatorDto dto) throws Exception;
}
