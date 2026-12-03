/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi, afterEach } from 'vitest'
import {
  encodeRecorderTakeForTests,
  RECORDER_DOWNLOAD_FORMAT_OPTIONS,
  shareTakeFile,
} from './recorderExport'
import * as transform from './transform'
import * as recorderDb from '../offline/recorderDb'
import * as osShare from '../adapters/system/osShare'
import type { RecorderTake } from '../types/recorder'

const sampleTake: RecorderTake = {
  id: 'take-1',
  sessionId: 'sess-1',
  label: 'Take 1',
  createdAt: '2026-01-01T00:00:00.000Z',
  recordedAt: '2026-01-01T00:00:00.000Z',
  durationSec: 1,
  mime: 'audio/webm',
  sampleRate: 48000,
  channels: 1,
  bitRate: 128000,
  byteLength: 5,
  edits: { pitchSemitones: 0, speed: 1, normalize: false, compress: null },
}

describe('recorderExport', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists original plus re-encode options', () => {
    expect(RECORDER_DOWNLOAD_FORMAT_OPTIONS.map((o) => o.value)).toEqual([
      'original',
      'mp3',
      'm4a',
    ])
  })

  it('always re-encodes (never catalog original passthrough)', async () => {
    const input = new Uint8Array([1, 2, 3, 4, 5])
    const spy = vi.spyOn(transform, 'prepareDownloadBytes').mockResolvedValue(new Uint8Array([9, 9]))
    const out = await encodeRecorderTakeForTests(input, 'mp3')
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        input,
        format: 'mp3',
        encodeQuality: 'standard',
      }),
    )
    expect(out).not.toBe(input)
    expect(Array.from(out)).toEqual([9, 9])
  })

  it('shareTakeFile opens OS share with a prepared File', async () => {
    vi.spyOn(recorderDb, 'getRecorderBlob').mockResolvedValue({
      id: sampleTake.id,
      mime: 'audio/webm',
      data: new Uint8Array([1, 2, 3, 4, 5]).buffer,
    })
    vi.spyOn(osShare, 'canShareFiles').mockReturnValue(true)
    const shareSpy = vi.spyOn(osShare, 'shareFiles').mockResolvedValue('shared')

    await expect(shareTakeFile(sampleTake, 'Warmups', 'original')).resolves.toBe('shared')
    expect(shareSpy).toHaveBeenCalledTimes(1)
    const [files, opts] = shareSpy.mock.calls[0]!
    expect(files).toHaveLength(1)
    expect(files[0]!.name).toMatch(/^Warmups_Take_1\.webm$/)
    expect(files[0]!.type).toContain('webm')
    expect(opts).toEqual(expect.objectContaining({ title: 'Take 1' }))
  })

  it('shareTakeFile returns unsupported when Web Share files are unavailable', async () => {
    vi.spyOn(osShare, 'canShareFiles').mockReturnValue(false)
    const blobSpy = vi.spyOn(recorderDb, 'getRecorderBlob')
    await expect(shareTakeFile(sampleTake, 'Warmups', 'original')).resolves.toBe('unsupported')
    expect(blobSpy).not.toHaveBeenCalled()
  })
})
