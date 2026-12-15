-- Managed databases such as CloudNativePG let only the owner connect by default.
DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO obdeck_app', current_database());
END
$$;
