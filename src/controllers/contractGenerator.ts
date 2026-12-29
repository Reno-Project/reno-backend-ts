import { type Request, type Response } from "express";
import { CONTRACT_TEMPLATE, type ContractBlock, type ContractType } from "../config/contractTemplate";
import { contractFileName, renderContractPdf } from "../services/contractGenerator.service";
import { type APIResponse } from "../types/utils/api";
import Logger from "../utils/logger";
import { errorDetails } from "../utils/errorDetails";
import { contractInputSchema, contractValidationProblems } from "../validation/contractGenerator";

export const getContractTemplate = (
  _req: Request,
  res: Response<APIResponse<Record<ContractType, ContractBlock[]>>>
) => {
  return res.json({ error: null, data: CONTRACT_TEMPLATE });
};

export const createContractPdf = async (req: Request, res: Response) => {
  const parsed = contractInputSchema.safeParse(req.body);
  if (!parsed.success) {
    const problems = contractValidationProblems(parsed.error);
    return res.status(400).json({
      error: { message: problems[0]?.message ?? "Invalid request body", details: problems },
      data: null,
    });
  }

  try {
    const pdf = await renderContractPdf(parsed.data);
    const fileName = contractFileName(parsed.data);
    const asciiName = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
    );
    res.setHeader("Content-Length", String(pdf.length));
    return res.end(pdf);
  } catch (error) {
    Logger.error(error);
    return res.status(500).json({
      error: { message: "Could not build the contract PDF", details: errorDetails(error) },
      data: null,
    });
  }
};
