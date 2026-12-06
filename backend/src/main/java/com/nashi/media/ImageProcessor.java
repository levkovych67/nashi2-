package com.nashi.media;

import com.drew.imaging.ImageMetadataReader;
import com.drew.metadata.exif.ExifIFD0Directory;
import com.nashi.api.UnavailableException;
import com.nashi.api.UnsupportedMediaException;
import net.coobird.thumbnailator.Thumbnails;
import org.springframework.stereotype.Component;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Graphics2D;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Duration;
import java.util.Iterator;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Turns an uploaded JPEG/PNG/WebP into a display JPEG and a thumbnail, and a stored photo into the small avatar of
 * the map pins and the lists ({@link #avatar}). The pixels are decoded, rotated by the EXIF Orientation and
 * re-encoded from a {@link BufferedImage} with no metadata, so EXIF, GPS and XMP never reach storage.
 * <p>
 * Memory is bounded because the form is public: a canvas over {@value #MAX_PIXELS} pixels is refused from its header,
 * a larger one is decoded subsampled so its longer side is at most {@value #MAX_DECODE_SIDE} (about 40 MB per copy),
 * and at most {@value #PERMITS} images are processed at a time. An upload that gets no slot within
 * {@link #PERMIT_WAIT} is answered 503 {@code UNAVAILABLE} instead of queueing without bound.
 */
@Component
public class ImageProcessor {

    static final int MAX_SIDE = 1600;
    static final int THUMB_SIDE = 400;
    static final float JPEG_QUALITY = 0.85f;
    /** Shorter side of an avatar: twice the 44 px pin circle, for 2x screens. */
    public static final int AVATAR_SIDE = 96;
    /** An avatar is only ever seen at 44 px, so it can be compressed harder than a photo (3-5 KB). */
    static final float AVATAR_QUALITY = 0.8f;
    /** Refuses decompression bombs: a small file can declare a huge canvas. */
    static final long MAX_PIXELS = 40_000_000L;
    /** Longest side decoded into memory; twice {@link #MAX_SIDE}, so the downscale still has detail to work with. */
    static final int MAX_DECODE_SIDE = 3200;
    static final int PERMITS = 2;
    static final Duration PERMIT_WAIT = Duration.ofSeconds(10);

    private final Semaphore permits;
    private final Duration permitWait;

    public ImageProcessor() {
        this(PERMITS, PERMIT_WAIT);
    }

    ImageProcessor(int permits, Duration permitWait) {
        this.permits = new Semaphore(permits, true);
        this.permitWait = permitWait;
    }

    /**
     * @param field name of the upload for the error ({@code images[2]})
     * @throws UnsupportedMediaException for an unknown format or a file that cannot be decoded
     * @throws UnavailableException when no processing slot frees up within {@link #PERMIT_WAIT}
     */
    public ProcessedImage process(byte[] input, String field) {
        if (ImageFormat.sniff(input).isEmpty()) {
            throw new UnsupportedMediaException(field);
        }
        return withPermit(() -> processNow(input, field));
    }

    /**
     * The avatar of a stored photo: a JPEG without metadata whose shorter side is {@value #AVATAR_SIDE} px (never
     * scaled up), orientation applied and nothing cropped; the pin crops it to a circle itself
     * ({@code object-fit: cover}). Holds a processing slot like an upload.
     *
     * @throws IllegalArgumentException when the bytes are not a JPEG, PNG or WebP that can be decoded, or the canvas
     *                                  is over {@value #MAX_PIXELS} pixels
     * @throws UnavailableException     when no processing slot frees up within {@link #PERMIT_WAIT}
     */
    public byte[] avatar(byte[] image) {
        if (ImageFormat.sniff(image).isEmpty()) {
            throw new IllegalArgumentException("not a JPEG, PNG or WebP");
        }
        return withPermit(() -> avatarNow(image));
    }

    /**
     * Width and height of an image as its header declares them (before the EXIF Orientation; the shorter side is the
     * same either way), without decoding any pixel; {@code null} when no reader knows the bytes.
     */
    public static Dimension sourceSize(byte[] input) {
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(input))) {
            Iterator<ImageReader> readers = in == null ? null : ImageIO.getImageReaders(in);
            if (readers == null || !readers.hasNext()) {
                return null;
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                return new Dimension(reader.getWidth(0), reader.getHeight(0));
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    /** Runs {@code work} holding one of the {@value #PERMITS} processing slots (fair, so uploads go in order). */
    <T> T withPermit(Supplier<T> work) {
        try {
            if (!permits.tryAcquire(permitWait.toMillis(), TimeUnit.MILLISECONDS)) {
                throw busy();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw busy();
        }
        try {
            return work.get();
        } finally {
            permits.release();
        }
    }

    private static UnavailableException busy() {
        return new UnavailableException("Сервер зараз обробляє інші фото. Спробуйте за хвилину");
    }

    private ProcessedImage processNow(byte[] input, String field) {
        BufferedImage oriented = decodeOriented(input);
        if (oriented == null) {
            throw new UnsupportedMediaException(field);
        }
        try {
            BufferedImage full = fitWithin(oriented, MAX_SIDE);
            return new ProcessedImage(encodeJpeg(full, JPEG_QUALITY), encodeJpeg(thumbnail(full), JPEG_QUALITY),
                    full.getWidth(), full.getHeight());
        } catch (IOException e) {
            throw new IllegalStateException("JPEG encoding failed", e);
        }
    }

    private byte[] avatarNow(byte[] input) {
        BufferedImage oriented = decodeOriented(input);
        if (oriented == null) {
            throw new IllegalArgumentException("cannot be decoded or is over " + MAX_PIXELS + " pixels");
        }
        try {
            return encodeJpeg(shorterSideWithin(oriented, AVATAR_SIDE), AVATAR_QUALITY);
        } catch (IOException e) {
            throw new IllegalStateException("JPEG encoding failed", e);
        }
    }

    /** Opaque RGB pixels with the EXIF Orientation applied; null when they cannot be decoded ({@link #decode}). */
    private static BufferedImage decodeOriented(byte[] input) {
        BufferedImage source;
        try {
            source = decode(input);
        } catch (IOException | RuntimeException e) {
            return null;
        }
        return source == null ? null : applyOrientation(toRgb(source), orientationOf(input));
    }

    /**
     * Integer subsampling factor that brings the longer side down to at most {@value #MAX_DECODE_SIDE}, chosen from
     * the header before any pixel is decoded (decoded side = ceil(side / factor)).
     */
    static int subsampling(int width, int height) {
        return Math.max(1, Math.ceilDiv(Math.max(width, height), MAX_DECODE_SIDE));
    }

    /** {@code null} when no reader knows the format or the canvas is over {@value #MAX_PIXELS} pixels. */
    static BufferedImage decode(byte[] input) throws IOException {
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(input))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                return null;
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if ((long) width * height > MAX_PIXELS) {
                    return null;
                }
                ImageReadParam param = reader.getDefaultReadParam();
                int factor = subsampling(width, height);
                param.setSourceSubsampling(factor, factor, 0, 0);
                return reader.read(0, param);
            } finally {
                reader.dispose();
            }
        }
    }

    /** EXIF Orientation 1-8; 1 when absent or unreadable. */
    private static int orientationOf(byte[] input) {
        try {
            var directory = ImageMetadataReader.readMetadata(new ByteArrayInputStream(input))
                    .getFirstDirectoryOfType(ExifIFD0Directory.class);
            if (directory != null && directory.containsTag(ExifIFD0Directory.TAG_ORIENTATION)) {
                return directory.getInt(ExifIFD0Directory.TAG_ORIENTATION);
            }
        } catch (Exception e) {
            // no readable metadata: show the pixels as stored
        }
        return 1;
    }

    /**
     * Opaque RGB for the JPEG encoder. A decoded photo without alpha in an RGB layout is used as it is (no copy);
     * anything else (alpha, grey, palette, 16-bit) is drawn onto white.
     */
    private static BufferedImage toRgb(BufferedImage source) {
        boolean rgbLayout = source.getType() == BufferedImage.TYPE_3BYTE_BGR
                || source.getType() == BufferedImage.TYPE_INT_RGB;
        return rgbLayout && !source.getColorModel().hasAlpha() ? source : flattenToRgb(source);
    }

    /** Opaque RGB; transparent areas become white (JPEG has no alpha). */
    private static BufferedImage flattenToRgb(BufferedImage source) {
        BufferedImage rgb = new BufferedImage(source.getWidth(), source.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = rgb.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, rgb.getWidth(), rgb.getHeight());
        g.drawImage(source, 0, 0, null);
        g.dispose();
        return rgb;
    }

    private static BufferedImage applyOrientation(BufferedImage img, int orientation) {
        int w = img.getWidth();
        int h = img.getHeight();
        AffineTransform t;
        boolean swap = false;
        switch (orientation) {
            case 2 -> t = new AffineTransform(-1, 0, 0, 1, w, 0);
            case 3 -> t = new AffineTransform(-1, 0, 0, -1, w, h);
            case 4 -> t = new AffineTransform(1, 0, 0, -1, 0, h);
            case 5 -> { t = new AffineTransform(0, 1, 1, 0, 0, 0); swap = true; }
            case 6 -> { t = new AffineTransform(0, 1, -1, 0, h, 0); swap = true; }
            case 7 -> { t = new AffineTransform(0, -1, -1, 0, h, w); swap = true; }
            case 8 -> { t = new AffineTransform(0, -1, 1, 0, 0, w); swap = true; }
            default -> { return img; }
        }
        BufferedImage out = new BufferedImage(swap ? h : w, swap ? w : h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.drawImage(img, t, null);
        g.dispose();
        return out;
    }

    /** Scales down so the longer side is at most {@code maxSide}; never scales up. */
    private static BufferedImage fitWithin(BufferedImage img, int maxSide) throws IOException {
        if (Math.max(img.getWidth(), img.getHeight()) <= maxSide) {
            return img;
        }
        return Thumbnails.of(img).size(maxSide, maxSide).asBufferedImage();
    }

    /** Scales down so the shorter side is at most {@code side}, keeping the aspect ratio; never scales up. */
    private static BufferedImage shorterSideWithin(BufferedImage img, int side) throws IOException {
        int w = img.getWidth();
        int h = img.getHeight();
        if (Math.min(w, h) <= side) {
            return img;
        }
        // forceSize: exactly `side` on the shorter side (fitting into a box could round it down to side - 1)
        int longer = (int) Math.round((double) Math.max(w, h) * side / Math.min(w, h));
        return w <= h
                ? Thumbnails.of(img).forceSize(side, longer).asBufferedImage()
                : Thumbnails.of(img).forceSize(longer, side).asBufferedImage();
    }

    /** Centre-cropped square, at most {@value #THUMB_SIDE} per side. */
    private static BufferedImage thumbnail(BufferedImage img) throws IOException {
        int side = Math.min(img.getWidth(), img.getHeight());
        BufferedImage square = img.getSubimage((img.getWidth() - side) / 2, (img.getHeight() - side) / 2, side, side);
        return fitWithin(square, THUMB_SIDE);
    }

    private static byte[] encodeJpeg(BufferedImage img, float quality) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        try {
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(quality);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (MemoryCacheImageOutputStream stream = new MemoryCacheImageOutputStream(out)) {
                writer.setOutput(stream);
                writer.write(null, new IIOImage(img, null, null), param);
            }
            return out.toByteArray();
        } finally {
            writer.dispose();
        }
    }
}
