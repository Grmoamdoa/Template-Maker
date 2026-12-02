export type {
  CanvasSize,
  CanvasCornerStyle,
  CanvasUnit,
  ImageFit,
  LegacyProjectDocumentV0,
  ProjectBackground,
  ProjectDocumentV1,
  ProjectMetadata,
  SceneNode,
  ShapeKind,
  TextAlign,
  TextNode,
  ShapeNode,
  ImageNode,
} from './document'
export {
  createDefaultProjectDocument,
  DEFAULT_CANVAS_SIZE,
  PROJECT_SCHEMA_VERSION,
} from './document'
export {
  CANVAS_MAX_DPI,
  CANVAS_MAX_SIZE_PX,
  CANVAS_MIN_DPI,
  CANVAS_MIN_SIZE_PX,
  CANVAS_SIZE_PRESETS,
  convertLength,
  displayToPixels,
  findMatchingCanvasPreset,
  getPresetById,
  normalizeCanvasPixels,
  pixelsToDisplay,
  validateCanvasInput,
} from './canvasSizing'
export type { CanvasInputValue, CanvasSizePreset, CanvasSizeValidationError } from './canvasSizing'
export {
  projectDocumentV0Schema,
  projectDocumentV1Schema,
  validateProjectDocumentV0,
  validateProjectDocumentV1,
} from './schema'
export {
  DocumentMigrationError,
  loadDocument,
  loadDocumentFromJson,
  migrateProjectDocument,
} from './migrations'
