import { Router } from "express";
import {
  listProducts,
  listActiveCategories,
  getSingleProduct,
  createNewProduct,
  updateExistingProduct,
  archiveExistingProduct,
  reactivateExistingProduct,
  checkProductDeletionEligibility,
  deleteUnusedProduct
} from "../controllers/productController.js";

const router = Router();

router.get("/categories", listActiveCategories);
router.get("/", listProducts);
router.get("/:id/deletion-eligibility", checkProductDeletionEligibility);
router.get("/:id", getSingleProduct);

router.post("/", createNewProduct);
router.patch("/:id", updateExistingProduct);
router.patch("/:id/archive", archiveExistingProduct);
router.patch("/:id/reactivate", reactivateExistingProduct);
router.delete("/:id", deleteUnusedProduct);

export default router;
