  import { Router } from "express";
  import {
    publicSettings,
    publicJobCategories,
    publicCategoryImage,
  } from "../controllers/publicController.js";

  const router = Router();

  router.get("/settings", publicSettings);
  router.get("/job-categories", publicJobCategories);
  router.get("/job-categories/:slug/image", publicCategoryImage);

  export default router;
