import { Router } from "express";
import { createContractPdf, getContractTemplate } from "../controllers/contractGenerator";
import { isReno } from "../middleware/auth";

const contractGeneratorRouter = Router();

contractGeneratorRouter.get("/template", isReno, getContractTemplate);
contractGeneratorRouter.post("/pdf", isReno, createContractPdf);

export default contractGeneratorRouter;
