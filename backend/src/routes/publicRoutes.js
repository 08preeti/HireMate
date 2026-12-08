  import { Router } from "express";
  import {
    publicSettings,
    publicJobCategories,
  } from "../controllers/publicController.js";

  const router = Router();

  router.get("/settings", publicSettings);
  router.get("/job-categories", publicJobCategories);

  export default router;
