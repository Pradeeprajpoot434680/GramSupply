INSERT INTO "PlatformSetting" (key, value, description, "updatedAt")
VALUES ('commerce.maintenance', 'false', 'Pause new commerce writes during approved maintenance.', NOW())
ON CONFLICT (key) DO NOTHING;
