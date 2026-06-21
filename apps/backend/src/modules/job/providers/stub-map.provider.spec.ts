import { StubMapProvider } from './stub-map.provider';

describe('StubMapProvider', () => {
  const provider = new StubMapProvider();

  it('국내 좌표는 valid', async () => {
    await expect(provider.validateCoordinate({ lat: 36.1, lng: 127.5 })).resolves.toEqual({
      valid: true,
    });
  });

  it('해외 좌표는 거절(reason 포함)', async () => {
    const r = await provider.validateCoordinate({ lat: 35.6895, lng: 139.6917 }); // Tokyo
    expect(r.valid).toBe(false);
    expect(r.reason).toBeTruthy();
  });

  it('geocode 는 MVP 미지원(throw)', async () => {
    await expect(provider.geocode('서울시 어딘가')).rejects.toThrow('미지원');
  });
});
