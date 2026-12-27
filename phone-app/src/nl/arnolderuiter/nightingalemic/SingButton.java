package nl.arnolderuiter.nightingalemic;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.view.View;
import android.widget.Button;

/** The round button. It grows with your voice, so you see that the phone hears you. */
final class SingButton extends View {
    private final Paint circle = new Paint(Paint.ANTI_ALIAS_FLAG), text = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float dp = getResources().getDisplayMetrics().density;
    private String label = "Sing";
    private float level;

    SingButton(Context context) {
        super(context);
        text.setTextAlign(Paint.Align.CENTER);
        text.setTypeface(Typeface.DEFAULT_BOLD);
        text.setTextSize(28 * dp);
        setClickable(true);
        setFocusable(true);
        show("Sing", 0xFF2A2648, 0xFFFFFFFF);
    }

    void show(String label, int back, int front) {
        this.label = label;
        setContentDescription(label);
        circle.setColor(back);
        text.setColor(front);
        invalidate();
    }

    void setLevel(float level) {
        this.level = level;
        invalidate();
    }

    @Override public CharSequence getAccessibilityClassName() { return Button.class.getName(); }

    @Override protected void onMeasure(int width, int height) {
        int size = Math.min((int) (300 * dp), MeasureSpec.getSize(width));
        setMeasuredDimension(size, size);
    }

    @Override protected void onDraw(Canvas canvas) {
        float middle = getWidth() / 2f, small = middle * 0.75f;
        canvas.drawCircle(middle, middle, Math.min(middle, small + level * 260 * dp), circle);
        canvas.drawText(label, middle, middle - (text.ascent() + text.descent()) / 2, text);
    }
}
