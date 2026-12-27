package nl.arnolderuiter.nightingalemic;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.ReaderException;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

/** Finds the QR code in a camera picture. */
final class QrCode {
    private QrCode() {}

    /** The picture starts with one brightness byte per pixel, as Android's NV21 does. Returns null without a code. */
    static String read(byte[] picture, int width, int height) {
        try {
            PlanarYUVLuminanceSource source = new PlanarYUVLuminanceSource(picture, width, height, 0, 0, width, height, false);
            return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
        } catch (ReaderException e) {
            return null;
        }
    }

    /**
     * The address in the code of "Sing with your phone", like https://192.168.1.10:64451/. Returns null for other codes,
     * such as the one of the phone remote, which has a path.
     */
    static String address(String text) {
        return text.matches("https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?/?") ? text.replaceFirst("^https?://", "").replace("/", "") : null;
    }
}
