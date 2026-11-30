package com.nashi.media;

import com.drew.imaging.ImageMetadataReader;
import com.drew.metadata.Metadata;
import com.drew.metadata.exif.ExifIFD0Directory;
import com.drew.metadata.exif.GpsDirectory;
import com.nashi.api.UnavailableException;
import com.nashi.api.UnsupportedMediaException;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.awt.Graphics2D;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ImageProcessorTest {

    private final ImageProcessor processor = new ImageProcessor();

    private static byte[] fixture(String name) throws IOException {
        try (InputStream in = ImageProcessorTest.class.getResourceAsStream("/images/" + name)) {
            return in.readAllBytes();
        }
    }

    private static BufferedImage decode(byte[] bytes) throws IOException {
        return ImageIO.read(new ByteArrayInputStream(bytes));
    }

    private static boolean isRed(int rgb) {
        Color c = new Color(rgb);
        return c.getRed() > 200 && c.getGreen() < 80 && c.getBlue() < 80;
    }

    @Test
    void sniffsFormatsByMagicBytes() throws IOException {
        assertThat(ImageFormat.sniff(fixture("rotated-gps.jpg"))).contains(ImageFormat.JPEG);
        assertThat(ImageFormat.sniff(fixture("photo.png"))).contains(ImageFormat.PNG);
        assertThat(ImageFormat.sniff(fixture("photo.webp"))).contains(ImageFormat.WEBP);
        assertThat(ImageFormat.sniff(fixture("fake.jpg"))).isEqualTo(Optional.empty());
        assertThat(ImageFormat.sniff(new byte[0])).isEmpty();
        assertThat(ImageFormat.sniff(new byte[] {(byte) 0xFF, (byte) 0xD8})).isEmpty();
    }

    @Test
    void rejectsRenamedPdf() throws IOException {
        byte[] pdf = fixture("fake.jpg");
        assertThatThrownBy(() -> processor.process(pdf, "images[2]"))
                .isInstanceOfSatisfying(UnsupportedMediaException.class, e -> assertThat(e.field()).isEqualTo("images[2]"));
    }

    @Test
    void rejectsCorruptImageWithKnownMagic() {
        byte[] bad = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0, 1, 2, 3};
        assertThatThrownBy(() -> processor.process(bad, "images[0]"))
                .isInstanceOfSatisfying(UnsupportedMediaException.class, e -> assertThat(e.field()).isEqualTo("images[0]"));
    }

    @Test
    void appliesOrientationAndStripsExif() throws Exception {
        byte[] input = fixture("rotated-gps.jpg");
        // the fixture really carries what the test claims to strip
        Metadata before = ImageMetadataReader.readMetadata(new ByteArrayInputStream(input));
        assertThat(before.getFirstDirectoryOfType(GpsDirectory.class)).isNotNull();
        assertThat(before.getFirstDirectoryOfType(ExifIFD0Directory.class).getInteger(ExifIFD0Directory.TAG_ORIENTATION))
                .isEqualTo(6);

        ProcessedImage result = processor.process(input, "images[0]");

        assertThat(result.width()).isEqualTo(1200);
        assertThat(result.height()).isEqualTo(1600);
        BufferedImage full = decode(result.full());
        assertThat(full.getWidth()).isEqualTo(1200);
        assertThat(full.getHeight()).isEqualTo(1600);
        assertThat(isRed(full.getRGB(full.getWidth() - 30, 30))).isTrue();
        assertThat(isRed(full.getRGB(30, 30))).isFalse();

        for (byte[] out : new byte[][] {result.full(), result.thumb()}) {
            Metadata after = ImageMetadataReader.readMetadata(new ByteArrayInputStream(out));
            assertThat(after.getFirstDirectoryOfType(GpsDirectory.class)).isNull();
            ExifIFD0Directory ifd0 = after.getFirstDirectoryOfType(ExifIFD0Directory.class);
            assertThat(ifd0 == null || !ifd0.containsTag(ExifIFD0Directory.TAG_ORIENTATION)).isTrue();
        }
    }

    @Test
    void doesNotUpscaleSmallImages() throws IOException {
        ProcessedImage result = processor.process(fixture("tiny.jpg"), "images[0]");
        assertThat(result.width()).isEqualTo(300);
        assertThat(result.height()).isEqualTo(200);
        BufferedImage full = decode(result.full());
        assertThat(full.getWidth()).isEqualTo(300);
        assertThat(full.getHeight()).isEqualTo(200);
        // thumb: centre-cropped square, scaled down only
        BufferedImage thumb = decode(result.thumb());
        assertThat(thumb.getWidth()).isEqualTo(200);
        assertThat(thumb.getHeight()).isEqualTo(200);
    }

    @Test
    void thumbIs400Square() throws IOException {
        ProcessedImage result = processor.process(fixture("rotated-gps.jpg"), "images[0]");
        BufferedImage thumb = decode(result.thumb());
        assertThat(thumb.getWidth()).isEqualTo(400);
        assertThat(thumb.getHeight()).isEqualTo(400);
        // centre crop of the portrait image: the red corner marker is cropped away
        assertThat(isRed(thumb.getRGB(370, 30))).isFalse();
    }

    @Test
    void decodesPngAndWebp() throws IOException {
        for (String name : new String[] {"photo.png", "photo.webp"}) {
            ProcessedImage result = processor.process(fixture(name), "images[0]");
            assertThat(result.width()).isEqualTo(800);
            assertThat(result.height()).isEqualTo(600);
            assertThat(ImageFormat.sniff(result.full())).contains(ImageFormat.JPEG);
            assertThat(ImageFormat.sniff(result.thumb())).contains(ImageFormat.JPEG);
        }
    }

    @Test
    void flattensTransparencyOntoWhite() throws IOException {
        ProcessedImage result = processor.process(fixture("photo.png"), "images[0]");
        BufferedImage full = decode(result.full());
        Color transparentSpot = new Color(full.getRGB(50, 50));
        assertThat(transparentSpot.getRed()).isGreaterThan(235);
        assertThat(transparentSpot.getGreen()).isGreaterThan(235);
        assertThat(transparentSpot.getBlue()).isGreaterThan(235);
        Color opaqueSpot = new Color(full.getRGB(400, 300));
        assertThat(opaqueSpot.getRed()).isGreaterThan(150);
        assertThat(opaqueSpot.getGreen()).isLessThan(110);
    }

    private static byte[] encode(BufferedImage img, String format) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertThat(ImageIO.write(img, format, out)).isTrue();
        return out.toByteArray();
    }

    @Test
    void subsamplingFactorKeepsTheDecodedLongerSideWithin3200() {
        assertThat(ImageProcessor.subsampling(3200, 100)).isEqualTo(1);
        assertThat(ImageProcessor.subsampling(100, 3201)).isEqualTo(2);
        assertThat(ImageProcessor.subsampling(5000, 4000)).isEqualTo(2);
        assertThat(ImageProcessor.subsampling(10_000, 4000)).isEqualTo(4);
        assertThat(ImageProcessor.subsampling(4000, 8000)).isEqualTo(3);
    }

    @Test
    void decodesALargeImageSubsampled() throws IOException {
        BufferedImage big = new BufferedImage(5000, 4000, BufferedImage.TYPE_3BYTE_BGR);
        Graphics2D g = big.createGraphics();
        g.setColor(new Color(30, 90, 200));
        g.fillRect(0, 0, 5000, 4000);
        g.setColor(Color.RED);
        g.fillRect(0, 0, 500, 500);
        g.dispose();
        byte[] jpeg = encode(big, "jpg");
        big = null;

        BufferedImage decoded = ImageProcessor.decode(jpeg);
        assertThat(decoded.getWidth()).isEqualTo(2500);
        assertThat(decoded.getHeight()).isEqualTo(2000);

        ProcessedImage result = processor.process(jpeg, "images[0]");
        assertThat(result.width()).isEqualTo(1600);
        assertThat(result.height()).isEqualTo(1280);
        BufferedImage full = decode(result.full());
        assertThat(isRed(full.getRGB(40, 40))).isTrue();
        assertThat(isRed(full.getRGB(1500, 1200))).isFalse();
        BufferedImage thumb = decode(result.thumb());
        assertThat(thumb.getWidth()).isEqualTo(400);
        assertThat(thumb.getHeight()).isEqualTo(400);
    }

    @Test
    void refusesMoreThan40Megapixels() throws IOException {
        // 1-bit PNGs: a 40 MP canvas costs 5 MB to build here and compresses to almost nothing
        byte[] atLimit = encode(new BufferedImage(8000, 5000, BufferedImage.TYPE_BYTE_BINARY), "png");
        ProcessedImage ok = processor.process(atLimit, "images[0]");
        assertThat(ok.width()).isEqualTo(1600);
        assertThat(ok.height()).isEqualTo(1000);

        byte[] overLimit = encode(new BufferedImage(8000, 5001, BufferedImage.TYPE_BYTE_BINARY), "png");
        assertThatThrownBy(() -> processor.process(overLimit, "images[1]"))
                .isInstanceOfSatisfying(UnsupportedMediaException.class, e -> assertThat(e.field()).isEqualTo("images[1]"));
    }

    @Test
    void avatarOfASquareThumbnailIs96SquareJpegOfAFewKilobytes() throws IOException {
        byte[] thumb = processor.process(encode(portraitLike(1200, 1600), "jpg"), "images[0]").thumb();

        byte[] avatar = processor.avatar(thumb);

        assertThat(ImageFormat.sniff(avatar)).contains(ImageFormat.JPEG);
        BufferedImage decoded = decode(avatar);
        assertThat(decoded.getWidth()).isEqualTo(96);
        assertThat(decoded.getHeight()).isEqualTo(96);
        assertThat(avatar.length).isLessThan(6 * 1024);
    }

    @Test
    void avatarScalesTheShorterSideTo96WithoutCroppingAndAppliesOrientation() throws Exception {
        byte[] input = fixture("rotated-gps.jpg");

        byte[] avatar = processor.avatar(input);

        // stored 2000x1500 with Orientation=6: a 1500x2000 portrait, so 96x128
        BufferedImage decoded = decode(avatar);
        assertThat(decoded.getWidth()).isEqualTo(96);
        assertThat(decoded.getHeight()).isEqualTo(128);
        // not cropped: the red corner marker (top-right after rotating) is still there
        assertThat(isRed(decoded.getRGB(decoded.getWidth() - 3, 2))).isTrue();
        assertThat(isRed(decoded.getRGB(2, 2))).isFalse();
        Metadata after = ImageMetadataReader.readMetadata(new ByteArrayInputStream(avatar));
        assertThat(after.getFirstDirectoryOfType(GpsDirectory.class)).isNull();
        ExifIFD0Directory ifd0 = after.getFirstDirectoryOfType(ExifIFD0Directory.class);
        assertThat(ifd0 == null || !ifd0.containsTag(ExifIFD0Directory.TAG_ORIENTATION)).isTrue();
    }

    @Test
    void avatarDecodesPngAndWebpAndLandscapeKeepsItsWidth() throws IOException {
        for (String name : new String[] {"photo.png", "photo.webp"}) {
            BufferedImage decoded = decode(processor.avatar(fixture(name)));
            assertThat(decoded.getWidth()).as(name).isEqualTo(128);
            assertThat(decoded.getHeight()).as(name).isEqualTo(96);
        }
        BufferedImage tiny = decode(processor.avatar(fixture("tiny.jpg")));
        assertThat(tiny.getWidth()).isEqualTo(144);
        assertThat(tiny.getHeight()).isEqualTo(96);
    }

    @Test
    void avatarNeverUpscales() throws IOException {
        BufferedImage decoded = decode(processor.avatar(encode(portraitLike(60, 80), "png")));
        assertThat(decoded.getWidth()).isEqualTo(60);
        assertThat(decoded.getHeight()).isEqualTo(80);
    }

    @Test
    void avatarRefusesWhatIsNotAnImageAndDecompressionBombs() throws IOException {
        byte[] pdf = fixture("fake.jpg");
        byte[] corrupt = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0, 1, 2, 3};
        byte[] overLimit = encode(new BufferedImage(8000, 5001, BufferedImage.TYPE_BYTE_BINARY), "png");

        for (byte[] bad : new byte[][] {pdf, corrupt, overLimit}) {
            assertThatThrownBy(() -> processor.avatar(bad)).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void avatarWaitsForAProcessingSlot() throws IOException {
        ImageProcessor oneSlot = new ImageProcessor(1, Duration.ofMillis(50));
        byte[] tiny = fixture("tiny.jpg");
        oneSlot.withPermit(() -> {
            assertThatThrownBy(() -> oneSlot.avatar(tiny)).isInstanceOf(UnavailableException.class);
            return null;
        });
        assertThat(decode(oneSlot.avatar(tiny)).getHeight()).isEqualTo(96);
    }

    /** A photo-like picture: soft gradients and a few shapes, so the JPEG size is close to a real portrait's. */
    private static BufferedImage portraitLike(int w, int h) {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setPaint(new java.awt.GradientPaint(0, 0, new Color(40, 60, 90), w, h, new Color(220, 180, 140)));
        g.fillRect(0, 0, w, h);
        java.util.Random rnd = new java.util.Random(7);
        for (int i = 0; i < 40; i++) {
            g.setColor(new Color(rnd.nextInt(256), rnd.nextInt(256), rnd.nextInt(256)));
            g.fillOval(rnd.nextInt(w), rnd.nextInt(h), 10 + rnd.nextInt(w / 3), 10 + rnd.nextInt(h / 3));
        }
        g.dispose();
        return img;
    }

    @Test
    void answersUnavailableWhenNoProcessingSlotFreesUpInTime() throws IOException {
        ImageProcessor oneSlot = new ImageProcessor(1, Duration.ofMillis(50));
        byte[] tiny = fixture("tiny.jpg");
        // The only slot is taken (as by a concurrent upload) while this upload waits for it
        oneSlot.withPermit(() -> {
            assertThatThrownBy(() -> oneSlot.process(tiny, "images[0]")).isInstanceOf(UnavailableException.class);
            return null;
        });
        // and is free again afterwards
        assertThat(oneSlot.process(tiny, "images[0]").width()).isEqualTo(300);
    }
}
