import { z } from 'zod'
import {
  CANVAS_MAX_DPI,
  CANVAS_MAX_SIZE_PX,
  CANVAS_MIN_DPI,
  CANVAS_MIN_SIZE_PX,
} from './canvasSizing'
import type { LegacyProjectDocumentV0, ProjectDocumentV1 } from './document'

const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{6})$/

export const canvasUnitSchema = z.enum(['px', 'in', 'mm'])
export const textAlignSchema = z.enum(['left', 'center', 'right'])
export const shapeKindSchema = z.enum(['rect', 'roundedRect', 'ellipse', 'line'])
export const imageFitSchema = z.enum(['cover', 'contain', 'stretch'])
export const canvasCornerStyleSchema = z.enum(['square', 'rounded'])

export const projectMetadataSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict()

export const canvasSizeSchema = z
  .object({
    width: z.number().int().min(CANVAS_MIN_SIZE_PX).max(CANVAS_MAX_SIZE_PX),
    height: z.number().int().min(CANVAS_MIN_SIZE_PX).max(CANVAS_MAX_SIZE_PX),
    unit: canvasUnitSchema,
    dpi: z.number().int().min(CANVAS_MIN_DPI).max(CANVAS_MAX_DPI),
  })
  .strict()

const sceneNodeBaseSchema = z
  .object({
    id: z.string().min(1),
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().nonnegative().max(20_000),
    height: z.number().nonnegative().max(20_000),
    rotation: z.number().min(-360).max(360),
    opacity: z.number().min(0).max(1),
    visible: z.boolean(),
    locked: z.boolean(),
    layer: z.number().int().nonnegative(),
  })
  .strict()

const textNodeSchema = sceneNodeBaseSchema
  .extend({
    type: z.literal('text'),
    text: z.string(),
    fontFamily: z.string().min(1),
    fontSize: z.number().positive().max(512),
    fontWeight: z.number().int().min(100).max(900),
    lineHeight: z.number().positive().max(5),
    align: textAlignSchema,
    color: z.string().regex(HEX_COLOR_REGEX),
  })
  .strict()

const shapeNodeSchema = sceneNodeBaseSchema
  .extend({
    type: z.literal('shape'),
    shapeType: shapeKindSchema,
    fill: z.string().regex(HEX_COLOR_REGEX),
    stroke: z.string().regex(HEX_COLOR_REGEX),
    strokeWidth: z.number().nonnegative().max(128),
    cornerRadius: z.number().nonnegative().max(2_000),
  })
  .strict()

const imageNodeSchema = sceneNodeBaseSchema
  .extend({
    type: z.literal('image'),
    assetId: z.string().min(1),
    fit: imageFitSchema,
  })
  .strict()

export const sceneNodeSchema = z.discriminatedUnion('type', [
  textNodeSchema,
  shapeNodeSchema,
  imageNodeSchema,
])

export const projectBackgroundSchema = z
  .object({
    color: z.string().regex(HEX_COLOR_REGEX),
    cornerStyle: canvasCornerStyleSchema.default('square'),
  })
  .strict()

export const projectDocumentV1Schema: z.ZodType<ProjectDocumentV1> = z
  .object({
    schemaVersion: z.literal(1),
    metadata: projectMetadataSchema,
    canvas: canvasSizeSchema,
    background: projectBackgroundSchema,
    nodes: z.array(sceneNodeSchema),
  })
  .strict()

export const projectDocumentV0Schema: z.ZodType<LegacyProjectDocumentV0> = z
  .object({
    schemaVersion: z.literal(0),
    metadata: projectMetadataSchema,
    canvas: canvasSizeSchema,
  })
  .strict()

export function validateProjectDocumentV1(input: unknown): ProjectDocumentV1 {
  return projectDocumentV1Schema.parse(input)
}

export function validateProjectDocumentV0(input: unknown): LegacyProjectDocumentV0 {
  return projectDocumentV0Schema.parse(input)
}
