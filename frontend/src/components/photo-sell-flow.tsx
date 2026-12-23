import { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Camera, Check, Sparkles, Upload, ArrowLeft, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AIDetectionResult } from "@shared/schema";
import { useCatalogCategories } from "@/hooks/use-catalog-categories";
import { motion, AnimatePresence } from "framer-motion";
import { apiRequest } from "@/lib/queryClient";
import { useCurrency } from "@/contexts/currency-context";

interface PhotoSellFlowProps {
  onComplete?: (data: AIDetectionResult & { image: string }) => void | Promise<void>;
  onCancel?: () => void;
  onManualListing?: () => void;
  onViewListing?: (data: AIDetectionResult) => void;
}

type Step = "capture" | "analyzing" | "results" | "success";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_ASSIST_DATA_URL_CHARS = 1_000_000;
const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

async function compressPhotoForAssist(file: File): Promise<string> {
  if (!acceptedImageTypes.has(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error("This image is too large to process. Choose an image under 20 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("This image could not be opened. Choose another photo."));
      element.src = objectUrl;
    });
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error("This image has no readable dimensions. Choose another photo.");
    }

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image processing is unavailable in this browser.");

    let longestSide = 1600;
    let quality = 0.86;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const scale = Math.min(1, longestSide / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (
        dataUrl.length <= MAX_ASSIST_DATA_URL_CHARS &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl)
      ) {
        return dataUrl;
      }
      longestSide = Math.max(240, Math.round(longestSide * 0.78));
      quality = Math.max(0.42, quality - 0.06);
    }
    throw new Error("This image could not be reduced below 1 MB. Choose a smaller photo.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

type ImageAssistResponse = {
  available: true;
  draftOnly: true;
  suggestion: {
    productName: string;
    suggestedCategory: string;
    suggestedSubcategory: string;
    unit: string;
  };
};

export function PhotoSellFlow({ onComplete, onCancel, onManualListing, onViewListing }: PhotoSellFlowProps) {
  const { t, i18n } = useTranslation();
  const { region, currency } = useCurrency();
  const [step, setStep] = useState<Step>("capture");
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [editedDetection, setEditedDetection] = useState<AIDetectionResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [listingError, setListingError] = useState<string | null>(null);
  const [isCreatingListing, setIsCreatingListing] = useState(false);
  const [qualityConfirmed, setQualityConfirmed] = useState(false);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { data: sellerTaxonomy = [] } = useCatalogCategories("seller");
  const selectedCategory = sellerTaxonomy.find((category) => category.id === editedDetection?.suggestedCategory);
  const quantityValue = Number(editedDetection?.estimatedQuantity);
  const canSubmit = Boolean(
    editedDetection &&
    editedDetection.productName.trim() &&
    editedDetection.suggestedCategory &&
    editedDetection.suggestedSubcategory &&
    editedDetection.unit.trim() &&
    Number.isFinite(editedDetection.suggestedPrice) &&
    editedDetection.suggestedPrice > 0 &&
    Number.isInteger(quantityValue) &&
    quantityValue > 0 &&
    qualityConfirmed &&
    reviewConfirmed,
  );

  const handleCapture = () => {
    fileInputRef.current?.click();
  };

  const startAnalysis = async (imageDataUrl: string) => {
    setStep("analyzing");
    setAnalysisError(null);
    setListingError(null);
    setQualityConfirmed(false);
    setReviewConfirmed(false);

    try {
      const response = await apiRequest("POST", "/api/ai/image-assist", {
        imageDataUrl,
        locale: {
          country: region.code,
          currency,
          language: i18n.language,
        },
      });
      const data = await response.json() as ImageAssistResponse;
      const suggestion = data?.suggestion;
      if (
        data?.available !== true ||
        data?.draftOnly !== true ||
        !suggestion ||
        ![suggestion.productName, suggestion.suggestedCategory, suggestion.suggestedSubcategory, suggestion.unit]
          .every((value) => typeof value === "string" && value.trim().length > 0)
      ) {
        throw new Error("Photo suggestions are unavailable right now.");
      }

      const result: AIDetectionResult = {
        productName: suggestion.productName,
        confidence: 0,
        suggestedCategory: suggestion.suggestedCategory,
        suggestedSubcategory: suggestion.suggestedSubcategory,
        estimatedQuantity: "",
        qualityGrade: "A",
        suggestedPrice: 0,
        unit: suggestion.unit,
      };
      setCapturedImage(imageDataUrl);
      setEditedDetection(result);
      setStep("results");
    } catch (error) {
      const status = (error as { status?: number; message?: string })?.status
        ?? Number((error as { message?: string })?.message?.match(/^(\d{3}):/)?.[1]);
      setStep("capture");
      setAnalysisError(status === 503
        ? "Photo suggestions are unavailable right now. No listing details were inferred. You can create a listing manually or try again."
        : error instanceof Error && !/^\d{3}:/.test(error.message)
          ? error.message
          : "Photo suggestions could not be loaded. No listing details were inferred. You can create a listing manually or try again.");
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = e.target.files?.[0];
    if (file) {
      setAnalysisError(null);
      setCapturedImage(null);
      setEditedDetection(null);
      try {
        const imageDataUrl = await compressPhotoForAssist(file);
        setCapturedImage(imageDataUrl);
        await startAnalysis(imageDataUrl);
      } catch (error) {
        setStep("capture");
        setAnalysisError(error instanceof Error ? error.message : "This image could not be processed.");
      } finally {
        input.value = "";
      }
    }
  };

  const handleAccept = async () => {
    if (!editedDetection || !capturedImage || !canSubmit || isCreatingListing) return;

    setListingError(null);
    setIsCreatingListing(true);
    try {
      await onComplete?.({ ...editedDetection, image: capturedImage });
      setStep("success");
    } catch (error) {
      setListingError(error instanceof Error ? error.message.replace(/^\d+:\s*/, "") : "Unable to create this listing.");
    } finally {
      setIsCreatingListing(false);
    }
  };

  const handleEdit = (field: keyof AIDetectionResult, value: string | number) => {
    if (editedDetection) {
      setEditedDetection({ ...editedDetection, [field]: value });
      setReviewConfirmed(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-4 p-4 border-b bg-background">
        <Button variant="ghost" size="icon" onClick={onCancel} data-testid="button-back">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="font-semibold text-lg">{t("photo_sell.title")}</h1>
      </div>

      <AnimatePresence mode="wait">
        {step === "capture" && (
          <motion.div
            key="capture"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="p-4 flex flex-col items-center justify-center min-h-[60vh]"
          >
            <input
              type="file"
              ref={fileInputRef}
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="hidden"
              onChange={handleFileChange}
              data-testid="input-photo-capture"
            />
            
            <div className="text-center mb-8">
              <h2 className="text-2xl font-bold mb-2">{t("photo_sell.take_photo_title")}</h2>
              <p className="text-muted-foreground">
                {t("photo_sell.take_photo_description")}
              </p>
            </div>

            {capturedImage && analysisError && (
              <div className="mb-5 w-full max-w-md space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4" role="alert">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                  <p className="text-sm leading-relaxed text-amber-950">{analysisError}</p>
                </div>
                <Button variant="outline" className="w-full border-amber-900/20 bg-white" onClick={() => void startAnalysis(capturedImage)}>
                  Try photo suggestions again
                </Button>
              </div>
            )}
            {!capturedImage && analysisError && (
              <p className="mb-5 w-full max-w-md rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="alert">
                {analysisError}
              </p>
            )}

            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className="h-32 w-32 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-lg mb-8"
              onClick={handleCapture}
              data-testid="button-take-photo"
            >
              <Camera className="h-16 w-16" />
            </motion.button>

            <Button
              variant="outline"
              className="gap-2"
              onClick={handleCapture}
              data-testid="button-upload-photo"
            >
              <Upload className="h-4 w-4" />
              {t("photo_sell.upload_from_gallery")}
            </Button>
            <Button variant="ghost" className="mt-3" onClick={onManualListing} data-testid="button-manual-listing">Create listing manually</Button>
          </motion.div>
        )}

        {step === "analyzing" && (
          <motion.div
            key="analyzing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="p-4 flex flex-col items-center justify-center min-h-[60vh]"
          >
            {capturedImage && (
              <div className="w-48 h-48 rounded-2xl overflow-hidden mb-6 ring-4 ring-primary/20">
                <img src={capturedImage} alt="Captured product image being analysed" className="w-full h-full object-cover" />
              </div>
            )}
            
            <div className="flex items-center gap-2" role="status" aria-live="polite">
              <Sparkles className="h-5 w-5 text-primary animate-pulse" />
              <span className="font-medium">Checking the photo for a product suggestion…</span>
            </div>
          </motion.div>
        )}

        {step === "results" && editedDetection && (
          <motion.div
            key="results"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="p-4"
          >
            <div className="flex gap-4 mb-6">
              {capturedImage && (
                <div className="w-24 h-24 rounded-xl overflow-hidden flex-shrink-0">
                  <img src={capturedImage} alt={`Uploaded image for ${editedDetection.productName || "product suggestion"}`} className="w-full h-full object-cover" />
                </div>
              )}
              <div className="flex-1">
                <Badge variant="secondary" className="mb-2 border border-emerald-900/10 bg-[#f0f5ed] text-emerald-950">
                  Image suggestion · review and edit
                </Badge>
                <h2 className="text-xl font-bold">{editedDetection.productName}</h2>
                <p className="text-sm text-muted-foreground">This is a suggestion, not a verified identification.</p>
              </div>
            </div>

            <Card className="mb-4">
              <CardContent className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Category · confirm selection</span>
                  <Select
                    value={editedDetection.suggestedCategory}
                    onValueChange={(categoryId) => {
                      const category = sellerTaxonomy.find((item) => item.id === categoryId);
                      handleEdit("suggestedCategory", categoryId);
                      if (category && !category.subcategories.some((item) => item.id === editedDetection.suggestedSubcategory)) {
                        handleEdit("suggestedSubcategory", category.subcategories[0]?.id || "");
                      }
                    }}
                  >
                    <SelectTrigger className="w-48" data-testid="select-seller-category">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {sellerTaxonomy.map((category) => (
                        <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Subcategory · confirm selection</span>
                  <Select
                    value={editedDetection.suggestedSubcategory}
                    onValueChange={(value) => handleEdit("suggestedSubcategory", value)}
                  >
                    <SelectTrigger className="w-48" data-testid="select-seller-subcategory">
                      <SelectValue placeholder="Select a subcategory" />
                    </SelectTrigger>
                    <SelectContent>
                      {selectedCategory?.subcategories.map((subcategory) => (
                        <SelectItem key={subcategory.id} value={subcategory.id}>{subcategory.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Product name · seller edits</span>
                  <div className="flex items-center gap-2">
                    <Input
                      value={editedDetection.productName}
                      onChange={(e) => handleEdit("productName", e.target.value)}
                      className="w-40 text-right"
                      data-testid="input-product-name"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Quantity · seller entered</span>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="Enter amount"
                    value={editedDetection.estimatedQuantity}
                    onChange={(e) => handleEdit("estimatedQuantity", e.target.value)}
                    className="w-32 text-right"
                    data-testid="input-quantity"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Quality · seller assessed</span>
                  <Select
                    value={qualityConfirmed ? editedDetection.qualityGrade : ""}
                    onValueChange={(value) => {
                      handleEdit("qualityGrade", value);
                      setQualityConfirmed(true);
                      setReviewConfirmed(false);
                    }}
                  >
                    <SelectTrigger className="w-32" data-testid="select-quality">
                      <SelectValue placeholder="Choose grade" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="A">Grade A</SelectItem>
                      <SelectItem value="B">Grade B</SelectItem>
                      <SelectItem value="C">Grade C</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Price · seller entered</span>
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-semibold text-muted-foreground">{currency}</span>
                    <Input
                      type="number"
                      min="0.01"
                      step="any"
                      placeholder="0"
                      value={editedDetection.suggestedPrice || ""}
                      onChange={(e) => handleEdit("suggestedPrice", e.target.value === "" ? 0 : Number(e.target.value))}
                      className="w-24 text-right"
                      data-testid="input-price"
                    />
                    <span className="text-muted-foreground">/{editedDetection.unit}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Unit · seller confirms</span>
                  <Input
                    value={editedDetection.unit}
                    onChange={(e) => handleEdit("unit", e.target.value)}
                    className="w-32 text-right"
                    data-testid="input-unit"
                  />
                </div>
              </CardContent>
            </Card>

            <div className="space-y-3">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-900/10 bg-[#f7faf5] p-3 text-sm leading-relaxed text-slate-700">
                <input
                  type="checkbox"
                  checked={reviewConfirmed}
                  onChange={(event) => setReviewConfirmed(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-800"
                  data-testid="checkbox-confirm-listing-review"
                />
                <span>I reviewed and confirm these details. Create the listing only with this information.</span>
              </label>
              {listingError && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" data-testid="photo-sell-listing-error">{listingError}</p>}
              <Button className="w-full gap-2" size="lg" onClick={handleAccept} disabled={isCreatingListing || !canSubmit} data-testid="button-accept-list">
                {isCreatingListing ? <Sparkles className="h-5 w-5 animate-pulse" /> : <Check className="h-5 w-5" />}
                {t("photo_sell.accept_list")}
              </Button>
              {!canSubmit && <p className="text-center text-xs text-muted-foreground">Enter a price and quantity, choose a quality grade, and confirm your review to continue.</p>}
              <Button
                variant="ghost"
                className="w-full"
                onClick={() => {
                  setCapturedImage(null);
                  setEditedDetection(null);
                  setQualityConfirmed(false);
                  setReviewConfirmed(false);
                  setAnalysisError(null);
                  setStep("capture");
                }}
                data-testid="button-retake"
              >
                {t("photo_sell.retake_photo")}
              </Button>
            </div>
          </motion.div>
        )}

        {step === "success" && (
          <motion.div
            key="success"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="p-4 flex flex-col items-center justify-center min-h-[60vh]"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 200, damping: 10 }}
              className="h-24 w-24 rounded-full bg-green-500 flex items-center justify-center mb-6"
            >
              <Check className="h-12 w-12 text-white" />
            </motion.div>
            
            <h2 className="text-2xl font-bold mb-2">{t("photo_sell.listed_successfully")}</h2>
            <p className="text-muted-foreground text-center mb-6">
              {t("photo_sell.listed_description", { productName: editedDetection?.productName })}
            </p>

            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={() => editedDetection && onViewListing?.(editedDetection)}
                data-testid="button-view-listing"
              >
                {t("photo_sell.view_listing")}
              </Button>
              <Button
                onClick={() => {
                  setCapturedImage(null);
                  setEditedDetection(null);
                  setQualityConfirmed(false);
                  setReviewConfirmed(false);
                  setAnalysisError(null);
                  setStep("capture");
                }}
                data-testid="button-list-another"
              >
                {t("photo_sell.list_another")}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
