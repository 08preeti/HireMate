import { Router } from "express";
import { me } from "../controllers/sessionController.js";
import { authenticateAllowSuspended } from "../middleware/authenticate.js";

const router = Router();


// A suspended user may still ask who they are, so the app can show the account-status / appeal screen.
router.get("/me", authenticateAllowSuspended, me);

export default router;
