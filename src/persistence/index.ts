export { deleteProject, listProjects, saveProject } from './projectRepository'
export type { StoredProjectRecord } from './projectRepository'
export { parseTemplateDocument, readTemplateFile, serializeProjectDocument } from './fileTransfer'
export {
  AssetRepositoryError,
  cloneImageAssetsForProject,
  deleteAssetsForProject,
  deleteImageAsset,
  deleteUnreferencedAssetsForProject,
  getImageAsset,
  imageAssetLimits,
  listImageAssetsForProject,
  saveImageAsset,
} from './assetRepository'
export type { StoredImageAsset } from './assetRepository'
export {
  buildDuplicateName,
  normalizeProjectName,
  resolveUniqueName,
  suggestConflictName,
} from './projectNaming'
