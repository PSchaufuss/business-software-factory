@extends('layouts.portal')

@section('title', 'Owner login · Business Software Factory')

@section('content')
<div class="card" style="max-width: 480px; margin-inline: auto;">
    <h1>Owner login</h1>
    <form method="post" action="{{ route('owner.login.store') }}">
        @csrf
        <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" value="{{ old('email') }}" required>@error('email')<p class="error">{{ $message }}</p>@enderror</div>
        <div class="field" style="margin: 1rem 0;"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>@error('password')<p class="error">{{ $message }}</p>@enderror</div>
        <button type="submit">Sign in</button>
    </form>
</div>
@endsection
