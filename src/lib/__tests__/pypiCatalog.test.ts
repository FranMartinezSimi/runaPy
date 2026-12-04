import { describe, expect, it } from "vitest";
import { searchPypiCatalog } from "../pypiCatalog";

describe("searchPypiCatalog", () => {
  it("resolves import aliases like sklearn and cv2 at top rank", () => {
    const resSk = searchPypiCatalog("sklearn", []);
    expect(resSk[0]?.name).toBe("scikit-learn");

    const resCv = searchPypiCatalog("cv2", []);
    expect(resCv[0]?.name).toBe("opencv-python");
  });

  it("matches by domain keywords like excel or arima", () => {
    const excel = searchPypiCatalog("excel", []);
    expect(excel.some((p) => p.name === "openpyxl")).toBe(true);

    const arima = searchPypiCatalog("arima", []);
    expect(arima.some((p) => p.name === "statsmodels")).toBe(true);
  });

  it("marks already installed dependencies accurately including version pins", () => {
    const res = searchPypiCatalog("scikit", ["scikit-learn>=1.5", "pandas"]);
    expect(res[0]?.name).toBe("scikit-learn");
    expect(res[0]?.installed).toBe(true);
  });

  it("returns popular recommendations when query is empty", () => {
    const res = searchPypiCatalog("", ["pandas"]);
    expect(res.length).toBeGreaterThan(0);
    expect(res.some((p) => p.name === "scikit-learn")).toBe(true);
  });
});
