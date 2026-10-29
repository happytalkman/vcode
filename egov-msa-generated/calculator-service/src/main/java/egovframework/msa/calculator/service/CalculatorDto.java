package egovframework.msa.calculator.service;

import java.io.Serializable;
import jakarta.validation.constraints.NotBlank;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * @Class Name : CalculatorDto.java
 * @Description : 공학용 계산기 클라우드 MSA 데이터 전송 객체 (Jakarta Validation + OpenAPI 3 Schema)
 */
@Schema(description = "공학용 계산기 요청/응답 DTO")
public class CalculatorDto implements Serializable {

    private static final long serialVersionUID = 1L;

    /** 계산식 */
    @Schema(description = "계산식")
    private String expression;

    /** 피연산자1 */
    @Schema(description = "피연산자1")
    private double operand1;

    /** 피연산자2 */
    @Schema(description = "피연산자2")
    private double operand2;

    /** 연산자 */
    @NotBlank(message = "연산자은(는) 필수 입력값입니다.")
    @Schema(description = "연산자")
    private String operation;

    /** 결과 */
    @Schema(description = "결과")
    private double result;

    private int pageIndex = 1;
    private int pageUnit = 10;
    private int firstIndex = 0;
    private int recordCountPerPage = 10;
    private String searchKeyword = "";

    public String getExpression() { return this.expression; }
    public void setExpression(String expression) { this.expression = expression; }

    public double getOperand1() { return this.operand1; }
    public void setOperand1(double operand1) { this.operand1 = operand1; }

    public double getOperand2() { return this.operand2; }
    public void setOperand2(double operand2) { this.operand2 = operand2; }

    public String getOperation() { return this.operation; }
    public void setOperation(String operation) { this.operation = operation; }

    public double getResult() { return this.result; }
    public void setResult(double result) { this.result = result; }

    public int getPageIndex() { return pageIndex; }
    public void setPageIndex(int pageIndex) { this.pageIndex = pageIndex; }
    public int getPageUnit() { return pageUnit; }
    public void setPageUnit(int pageUnit) { this.pageUnit = pageUnit; }
    public int getFirstIndex() { return firstIndex; }
    public void setFirstIndex(int firstIndex) { this.firstIndex = firstIndex; }
    public int getRecordCountPerPage() { return recordCountPerPage; }
    public void setRecordCountPerPage(int recordCountPerPage) { this.recordCountPerPage = recordCountPerPage; }
    public String getSearchKeyword() { return searchKeyword; }
    public void setSearchKeyword(String searchKeyword) { this.searchKeyword = searchKeyword; }
}
