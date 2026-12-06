package com.nashi.upload;

import com.nashi.jobs.JobKind;
import com.nashi.jobs.JobRunLog;
import com.nashi.media.FileStorage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Hourly (only when {@code nashi.scheduling.enabled}): removes every upload older than {@code nashi.uploads.ttl}
 * (24 h, D-163) with its files under {@code uploads/{id}/}. An unclaimed one is an orphan of a form that was never
 * sent; a claimed one already had its files copied to {@code submissions/} (deleting a missing key is no error), and
 * its record is no longer needed. Deletion is best effort per key; a record whose keys could not all be deleted stays
 * for the next run. A run with nothing to do leaves no {@code jobs_runs} entry. The bucket's lifecycle rule on
 * {@code uploads/} (2 days, {@code infra/DEPLOY.md}) is the fallback.
 */
@Component
public class UploadCleanupJob {

    private static final Logger log = LoggerFactory.getLogger(UploadCleanupJob.class);

    private final MongoTemplate mongo;
    private final FileStorage storage;
    private final UploadService uploads;
    private final JobRunLog runLog;
    private final Clock clock;

    public UploadCleanupJob(MongoTemplate mongo, FileStorage storage, UploadService uploads, JobRunLog runLog,
                            Clock clock) {
        this.mongo = mongo;
        this.storage = storage;
        this.uploads = uploads;
        this.runLog = runLog;
        this.clock = clock;
    }

    /** @return how many uploads were removed */
    @Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.HOURS)
    public int run() {
        Instant cutoff = clock.instant().minus(uploads.ttl());
        Query due = Query.query(Criteria.where("createdAt").lt(cutoff));
        if (!mongo.exists(due, Upload.class)) {
            return 0;
        }
        Map<String, Object> report = runLog.run(JobKind.UPLOAD_CLEANUP, () -> cleanUp(due));
        return (Integer) report.get("removed");
    }

    private Map<String, Object> cleanUp(Query due) {
        int removed = 0;
        int orphans = 0;
        int filesFailed = 0;
        List<Upload> old = mongo.find(due, Upload.class);
        for (Upload u : old) {
            boolean allDeleted = true;
            for (String key : u.getKeys() == null ? List.<String>of() : u.getKeys()) {
                if (!key.startsWith("uploads/")) {
                    continue;
                }
                try {
                    storage.delete(key);
                } catch (RuntimeException e) {
                    allDeleted = false;
                    filesFailed++;
                    log.warn("Could not delete {} of upload {}", key, u.getId(), e);
                }
            }
            if (allDeleted) {
                mongo.remove(Query.query(Criteria.where("_id").is(u.getId())), Upload.class);
                removed++;
                if (u.getClaimedBy() == null) {
                    orphans++;
                }
            }
        }
        Map<String, Object> report = new LinkedHashMap<>();
        report.put("removed", removed);
        report.put("orphans", orphans);
        report.put("filesFailed", filesFailed);
        return report;
    }
}
