/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from "vitest";
import {
  PROFILE_PICTURE_MAX_BYTES,
  validateProfilePictureFile,
  validateProfilePictureFileDeep,
} from "./deferredProfilePicture";

function fileFromBytes(bytes, name, type) {
  return new File([new Uint8Array(bytes)], name, { type });
}

describe("deferredProfilePicture validation (shared with My Profile)", () => {
  it("accepts JPG/JPEG/PNG/WebP including image/jpg alias", async () => {
    const jpeg = await validateProfilePictureFileDeep(
      fileFromBytes([0xff, 0xd8, 0xff, 0xe0], "a.jpg", "image/jpeg")
    );
    expect(jpeg.ok).toBe(true);

    const jpegAlias = await validateProfilePictureFileDeep(
      fileFromBytes([0xff, 0xd8, 0xff, 0xe0], "a.jpeg", "image/jpg")
    );
    expect(jpegAlias.ok).toBe(true);

    const png = await validateProfilePictureFileDeep(
      fileFromBytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "a.png", "image/png")
    );
    expect(png.ok).toBe(true);

    const webp = await validateProfilePictureFileDeep(
      fileFromBytes(
        [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
        "a.webp",
        "image/webp"
      )
    );
    expect(webp.ok).toBe(true);
  });

  it("rejects oversized, spoofed, and corrupted files with clear messages", async () => {
    const bigFile = fileFromBytes([0xff, 0xd8, 0xff], "big.jpg", "image/jpeg");
    Object.defineProperty(bigFile, "size", {
      value: PROFILE_PICTURE_MAX_BYTES + 1,
    });
    const oversized = validateProfilePictureFile(bigFile);
    expect(oversized.ok).toBe(false);
    expect(oversized.message).toMatch(/5 MB/i);

    const spoof = await validateProfilePictureFileDeep(
      fileFromBytes([1, 2, 3, 4, 5, 6, 7, 8], "fake.jpg", "image/jpeg")
    );
    expect(spoof.ok).toBe(false);
    expect(spoof.message).toMatch(/invalid or corrupted/i);

    const gif = validateProfilePictureFile(
      fileFromBytes([0x47, 0x49, 0x46, 0x38], "a.gif", "image/gif")
    );
    expect(gif.ok).toBe(false);
    expect(gif.message).toMatch(/JPG, JPEG, PNG and WEBP/i);
  });
});
