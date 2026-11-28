package in.kotalabs.tailor;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Run on the actual tablet after building the native application. */
@RunWith(AndroidJUnit4.class)
public class WorkspaceSecurityTest {
    @Test
    public void privateWorkspaceDoesNotPermitAutomaticOsBackup() {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("in.kotalabs.tailor", context.getPackageName());
        assertFalse((context.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP) != 0);
    }
}
