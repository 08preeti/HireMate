import { Router } from "express";
  import * as wakeWords from "../controllers/wakeWordController.js";
  import {
    publicSettings,
    publicJobCategories,
    publicCategoryImage,
  } from "../controllers/publicController.js";

  const router = Router();

  router.get("/wake-words", wakeWords.publicList);
  router.get("/wake-words/:id/model", wakeWords.publicModel);
  router.get("/settings", publicSettings);
  router.get("/job-categories", publicJobCategories);
  router.get("/job-categories/:slug/image", publicCategoryImage);

  export default router;