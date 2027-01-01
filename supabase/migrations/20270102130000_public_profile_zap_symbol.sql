alter table public.public_profiles
  drop constraint if exists public_profiles_avatar_check;

alter table public.public_profiles
  add constraint public_profiles_avatar_check
  check (
    avatar in (
      'leaf', 'moon', 'sun', 'book', 'sparkles', 'heart', 'star', 'flower',
      'feather', 'pen', 'mountain', 'waves', 'cloud', 'flame', 'music',
      'compass', 'infinity', 'orbit', 'shell', 'aperture', 'person', 'bird',
      'coffee', 'eye', 'zap'
    )
  );
