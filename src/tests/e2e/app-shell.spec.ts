/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import { expect, test, type Download, type Page } from '@playwright/test'

function getPngDimensions(bytes: Buffer): { width: number; height: number } {
  if (bytes.length < 24) {
    throw new Error('Invalid PNG: missing IHDR chunk.')
  }

  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  }
}

async function collectDownloads(page: Page, trigger: () => Promise<void>, expectedCount: number) {
  const downloads: Download[] = []
  const onDownload = (download: Download) => {
    downloads.push(download)
  }

  page.on('download', onDownload)
  try {
    await trigger()
    await expect.poll(() => downloads.length).toBe(expectedCount)
    return downloads
  } finally {
    page.off('download', onDownload)
  }
}

test('app boot shows the editor shell', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByTestId('app-shell')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Template Builder' })).toBeVisible()
  await expect(page.getByTestId('editor-canvas')).toBeVisible()
})

test('supports selection, multi-select drag, snapping guides, and undo/redo shortcuts', async ({
  page,
}) => {
  await page.goto('/')

  const stageCanvas = page.locator('[data-testid="canvas-stage-shell"] canvas').first()
  const selectionCount = page.getByTestId('inspector-selection-count')
  const selectionBounds = page.getByTestId('inspector-selection-bounds')
  const guideCount = page.getByTestId('canvas-guide-count')

  await expect(stageCanvas).toBeVisible()
  await expect(selectionCount).toHaveText('0')
  await expect(page.locator('.layer-item')).toHaveCount(3)

  await stageCanvas.click({ position: { x: 210, y: 165 } })
  await expect(selectionCount).toHaveText('1')
  const singleSelectBounds = await selectionBounds.textContent()

  await page.keyboard.press('ArrowRight')
  await expect(selectionBounds).not.toHaveText(singleSelectBounds ?? '')

  await page.keyboard.down('Shift')
  await stageCanvas.click({ position: { x: 210, y: 255 } })
  await page.keyboard.up('Shift')
  await expect(selectionCount).toHaveText('2')

  const beforeMove = await selectionBounds.textContent()
  const canvasBounds = await stageCanvas.boundingBox()
  if (!canvasBounds) {
    throw new Error('Expected canvas bounding box for drag interaction')
  }

  await page.mouse.move(canvasBounds.x + 210, canvasBounds.y + 165)
  await page.mouse.down()
  await page.mouse.move(canvasBounds.x + 438, canvasBounds.y + 166, { steps: 14 })
  await expect(guideCount).not.toHaveText('0')
  await page.mouse.up()

  await expect(selectionBounds).not.toHaveText(beforeMove ?? '')
  const movedBounds = await selectionBounds.textContent()

  await page.keyboard.press('ControlOrMeta+KeyZ')
  await expect(selectionBounds).not.toHaveText(movedBounds ?? '')

  await page.keyboard.press('ControlOrMeta+Shift+KeyZ')
  await expect(selectionBounds).toHaveText(movedBounds ?? '')

  await stageCanvas.click({ position: { x: 8, y: 8 } })
  await expect(selectionCount).toHaveText('0')
})

test('supports content tools and inspector editing flows', async ({ page }) => {
  await page.goto('/')

  const layers = page.locator('.layer-item')
  await expect(layers).toHaveCount(3)

  await page.getByTestId('insert-text-button').click()
  await expect(layers).toHaveCount(4)
  await expect(page.getByTestId('inspector-selection-count')).toHaveText('1')

  await page.getByTestId('inspector-text-content').fill('Step 5 Text')
  await page.getByRole('heading', { name: 'Selection Properties' }).click()
  await expect(layers.first()).toContainText('Text: Step 5 Text')

  await page.getByTestId('inspector-text-color').evaluate((element, nextValue) => {
    const input = element as HTMLInputElement
    input.value = String(nextValue)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, '#ff3300')

  await page.getByTestId('insert-ellipse-button').click()
  await expect(layers).toHaveCount(5)
  await page.getByTestId('inspector-shape-fill').evaluate((element, nextValue) => {
    const input = element as HTMLInputElement
    input.value = String(nextValue)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, '#0088ff')

  await page.getByTestId('insert-image-input').setInputFiles('src/tests/fixtures/pixel.png')
  await expect(layers).toHaveCount(6)
  await expect(page.getByTestId('insert-image-error')).toHaveCount(0)

  await page.getByTestId('inspector-image-fit').selectOption('contain')

  await page.getByTestId('toolbar-delete-selection').click()
  await expect(layers).toHaveCount(5)
  await expect(page.getByTestId('inspector-selection-count')).toHaveText('0')

  await page.keyboard.press('ControlOrMeta+KeyZ')
  await expect(layers).toHaveCount(6)

  await page.keyboard.press('ControlOrMeta+KeyZ')
  await page.keyboard.press('ControlOrMeta+Shift+KeyZ')
  await expect(layers).toHaveCount(6)
})

test('shows e-ink readability warnings only in grayscale preview mode', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('insert-text-button').click()
  await page.getByTestId('inspector-text-font-size').fill('12')
  await page.getByTestId('inspector-text-font-size').blur()
  await page.getByTestId('inspector-text-color').evaluate((element, nextValue) => {
    const input = element as HTMLInputElement
    input.value = String(nextValue)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, '#999999')

  await expect(page.getByTestId('inspector-readability-hint')).toBeVisible()
  await expect(page.getByTestId('inspector-readability-list')).toHaveCount(0)

  await page.getByRole('button', { name: 'Grayscale Preview' }).click()
  await expect(page.getByTestId('inspector-readability-list')).toBeVisible()
  await expect(page.getByTestId('inspector-readability-item-0')).toContainText('Layer')
})

test('supports layer menu delete action', async ({ page }) => {
  await page.goto('/')

  const layers = page.locator('.layer-item')
  await expect(layers).toHaveCount(3)

  const firstLayerMenuTrigger = page.locator('[data-testid^="layer-menu-trigger-"]').first()
  await firstLayerMenuTrigger.click()

  const deleteAction = page.locator('[data-testid^="layer-menu-delete-"]').first()
  await deleteAction.click()

  await expect(layers).toHaveCount(2)
})

test('supports save, new, and reopen project flow', async ({ page }) => {
  await page.goto('/')

  const layers = page.locator('.layer-item')
  await expect(layers).toHaveCount(3)

  await page.getByTestId('insert-text-button').click()
  await expect(layers).toHaveCount(4)

  await page.getByTestId('toolbar-save-project').click()
  await expect(page.getByTestId('toolbar-save-state')).toContainText('Saved locally.')

  await page.getByTestId('toolbar-new-project').click()
  await expect(layers).toHaveCount(3)

  await page.getByTestId('toolbar-open-library').click()
  await expect(page.getByTestId('template-library-dialog')).toBeVisible()

  await page.evaluate(() => {
    window.confirm = () => true
  })
  await page.locator('[data-testid^="template-library-open-"]').first().click()

  await expect(layers).toHaveCount(4)
})

test('duplicates saved projects with deterministic naming', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('toolbar-save-project').click()
  await expect(page.getByTestId('toolbar-save-state')).toContainText('Saved locally.')

  await page.getByTestId('toolbar-open-library').click()
  await expect(page.getByTestId('template-library-dialog')).toBeVisible()

  await page.locator('[data-testid^="template-library-duplicate-"]').first().click()
  await expect(page.getByTestId('template-library-status')).toContainText('Duplicated')
  await expect(page.getByTestId('template-library-list')).toContainText('Untitled template Copy')
})

test('blocks rename conflicts with a suggested name', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('toolbar-save-project').click()
  await page.getByTestId('toolbar-open-library').click()
  await page.locator('[data-testid^="template-library-duplicate-"]').first().click()

  const duplicateRenameButton = page
    .locator('.template-library-row', { hasText: 'Untitled template Copy' })
    .first()
    .locator('[data-testid^="template-library-rename-"]')

  await page.evaluate(() => {
    ;(window as Window & { __lastAlertMessage?: string }).__lastAlertMessage = ''
    window.prompt = () => 'Untitled template'
    window.alert = (message?: string) => {
      ;(window as Window & { __lastAlertMessage?: string }).__lastAlertMessage = String(
        message ?? '',
      )
    }
  })

  await duplicateRenameButton.click()
  await expect(page.getByTestId('template-library-status')).toContainText(
    'Try "Untitled template 2" instead.',
  )
})

test('shows invalid import error and supports valid import', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('toolbar-open-library').click()
  const importInput = page.getByTestId('template-library-import-input')

  await importInput.setInputFiles('src/tests/fixtures/invalid-template.tmpl.json')
  await expect(page.getByTestId('template-library-error')).toBeVisible()

  await page.evaluate(() => {
    window.confirm = () => true
  })
  await importInput.setInputFiles('src/tests/fixtures/sample-template.tmpl.json')

  await expect(page.getByTestId('template-library-dialog')).toBeHidden()
  await expect(page.locator('.toolbar-subtitle')).toContainText('Imported Sample')
})

test('exports PNG with default canvas dimensions at 1x scale', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('toolbar-open-export-dialog').click()

  const [download] = await collectDownloads(
    page,
    async () => {
      await page.getByTestId('export-submit-button').click()
    },
    1,
  )

  expect(download.suggestedFilename()).toBe('untitled-template.png')
  const path = await download.path()
  if (!path) {
    throw new Error('Expected download path for PNG export')
  }

  const bytes = await readFile(path)
  const dimensions = getPngDimensions(bytes)
  expect(dimensions.width).toBe(1200)
  expect(dimensions.height).toBe(675)
})

test('exports PDF with canvas-size page mapping from canvas pixels and DPI', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('toolbar-open-export-dialog').click()
  await page.getByTestId('export-format-png').uncheck()
  await page.getByTestId('export-format-pdf').check()
  await page.getByTestId('export-format-png').uncheck()

  const [download] = await collectDownloads(
    page,
    async () => {
      await page.getByTestId('export-submit-button').click()
    },
    1,
  )

  expect(download.suggestedFilename()).toBe('untitled-template.pdf')
  const path = await download.path()
  if (!path) {
    throw new Error('Expected download path for PDF export')
  }

  const bytes = await readFile(path)
  const document = await PDFDocument.load(bytes)
  const exportedPage = document.getPage(0)
  expect(exportedPage.getWidth()).toBe(288)
  expect(exportedPage.getHeight()).toBe(162)
})

test('supports multi-format export in a single run', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('toolbar-open-export-dialog').click()
  await page.getByTestId('export-format-pdf').check()

  const downloads = await collectDownloads(
    page,
    async () => {
      await page.getByTestId('export-submit-button').click()
    },
    2,
  )

  const filenames = downloads.map((download) => download.suggestedFilename())
  expect(filenames).toContain('untitled-template.png')
  expect(filenames).toContain('untitled-template.pdf')
})
