import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHATER_MEDIA_BASE_URL, deleteChaterMedia, uploadChaterMedia } from './media'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Chater R2 media deletion', () => {
  it('uploads group avatars and personal group theme images with the group ID scope', async () => {
    const user = { uid: 'member_123', getIdToken: vi.fn(async () => 'test-id-token') }
    const file = new File(['image-bytes'], 'group-photo.png', { type: 'image/png' })
    const avatarUrl = CHATER_MEDIA_BASE_URL + '/media/users/member_123/groups/group_456/avatar/group-photo.png'
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, url: avatarUrl })
    })
    vi.stubGlobal('fetch', fetchMock)

    await uploadChaterMedia(user, file, { category: 'group', groupId: 'group_456' })

    expect(fetchMock).toHaveBeenCalledWith(CHATER_MEDIA_BASE_URL + '/upload', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({
        Authorization: 'Bearer test-id-token',
        'Content-Type': 'image/png',
        'X-Chater-Media-Category': 'group',
        'X-Chater-Group-Id': 'group_456'
      }),
      body: file
    }))
  })

  it('uploads a personal group wallpaper without changing shared group data', async () => {
    const user = { uid: 'member_123', getIdToken: vi.fn(async () => 'test-id-token') }
    const file = new File(['wallpaper-bytes'], 'theme.png', { type: 'image/png' })
    const themeUrl = CHATER_MEDIA_BASE_URL + '/media/users/member_123/wallpapers/groups/group_456/theme.png'
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, url: themeUrl })
    })
    vi.stubGlobal('fetch', fetchMock)

    await uploadChaterMedia(user, file, { category: 'wallpaper', scope: 'group', groupId: 'group_456' })

    expect(fetchMock).toHaveBeenCalledWith(CHATER_MEDIA_BASE_URL + '/upload', expect.objectContaining({
      headers: expect.objectContaining({
        'X-Chater-Media-Category': 'wallpaper',
        'X-Chater-Media-Scope': 'group',
        'X-Chater-Group-Id': 'group_456'
      })
    }))
  })
  it('deletes an authenticated user-owned object by its decoded R2 key', async () => {
    const user = { uid: 'member_123', getIdToken: vi.fn(async () => 'test-id-token') }
    const mediaUrl = CHATER_MEDIA_BASE_URL + '/media/users/member_123/wallpapers/general/background-image.png'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true })
    }))

    await deleteChaterMedia(user, mediaUrl)

    expect(fetch).toHaveBeenCalledWith(CHATER_MEDIA_BASE_URL + '/object', {
      method: 'DELETE',
      headers: {
        Authorization: 'Bearer test-id-token',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ objectKey: 'users/member_123/wallpapers/general/background-image.png' })
    })
  })

  it('rejects another account’s media before making a network request', async () => {
    const user = { uid: 'member_123', getIdToken: vi.fn(async () => 'test-id-token') }
    const otherUsersMedia = CHATER_MEDIA_BASE_URL + '/media/users/someone_else/profile/avatar.png'
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(deleteChaterMedia(user, otherUsersMedia)).rejects.toThrow('You can only remove media uploaded to your own Chater account.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports an unsuccessful R2 deletion without claiming success', async () => {
    const user = { uid: 'member_123', getIdToken: vi.fn(async () => 'test-id-token') }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, error: 'R2 deletion denied' })
    }))

    await expect(deleteChaterMedia(
      user,
      CHATER_MEDIA_BASE_URL + '/media/users/member_123/profile/avatar.png'
    )).rejects.toThrow('R2 deletion denied')
  })
})

it('preserves existing media during migration and maps its canonical verified destination',async()=>{
 const {migratedChaterMedia,resolveChaterMedia,isStoredWallpaper,LEGACY_COPY_VERIFIED}=await import('./media')
 const prior='https://res.cloudinary.com/amzak6nf/image/upload/v123/chater/wallpapers/member_123/chats/chat_456/photo.png'
 const destination=CHATER_MEDIA_BASE_URL+'/media/users/member_123/wallpapers/chats/chat_456/legacy-photo.png'
 expect(migratedChaterMedia(prior)).toBe(destination)
 expect(resolveChaterMedia(prior)).toBe(LEGACY_COPY_VERIFIED?destination:prior)
 expect(isStoredWallpaper(prior)).toBe(true)
 expect(isStoredWallpaper('https://evil.example/a.png')).toBe(false)
})

it('converts the previous R2 preview bucket URL to the verified production copy',async()=>{
 const {resolveChaterMedia}=await import('./media')
 expect(resolveChaterMedia('https://chater-r2-test.henrymeraldcompany.workers.dev/media/users/test_member/profile/preview.jpg')).toBe(CHATER_MEDIA_BASE_URL+'/media/users/test_member/profile/preview.jpg')
})
