-- Changes only the default for new rows. Existing choices stay intact.
alter table public.user_settings alter column theme_id set default 'obsidian-black';
