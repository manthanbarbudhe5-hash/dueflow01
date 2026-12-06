# Automation workflow

```text
Daily scheduler (09:00 Asia/Kolkata)
        |
        v
Find unpaid invoices
        |
        v
Choose reminder stage from due date
        |
        v
Check unique invoice/date/stage key
        |
        +---- already exists ---> Skip duplicate
        |
        v
Create reminder log
        |
        v
Dry-run enabled?
   | yes                 | no
   v                     v
Mark skipped        Send approved WhatsApp template
                         |
                    Sent / failed log
```

Before real delivery, verify customer consent, template approval, timezone/date semantics, and WhatsApp account quality. Production deployments should use a queue/worker and distributed locking rather than relying on a cron job inside multiple web instances.
