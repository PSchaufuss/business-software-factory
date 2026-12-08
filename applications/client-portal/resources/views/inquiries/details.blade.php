@extends('layouts.portal')

@section('title', 'Uddybning · Business Software Factory')

@section('content')
<div class="page-intro"><span class="eyebrow">Forespørgsel</span><h1>Uddyb jeres behov</h1><p>Svar på det, I ved. I kan lade et felt stå tomt, hvis noget endnu er uafklaret.</p></div>
<nav class="steps" aria-label="Formulartrin"><a href="{{ route('inquiries.create') }}">1 · Behov</a><span class="current">2 · Uddybning</span><span>3 · Kontakt</span></nav>
<form action="{{ route('inquiries.clarify') }}" method="post" class="card form-card">
    @csrf
    @if($errors->any())<p class="error-summary" role="alert">Gennemgå de markerede svar.</p>@endif
    @foreach($questions as $key => $question)
        <div class="form-section">
            <label class="question-label" for="clarification_{{ $key }}">{{ $question }}</label>
            <textarea id="clarification_{{ $key }}" name="clarifications[{{ $key }}]" rows="3" maxlength="1000">{{ old('clarifications.'.$key, $clarifications[$key] ?? '') }}</textarea>
            @error('clarifications.'.$key)<p class="error">{{ $message }}</p>@enderror
        </div>
    @endforeach
    <div class="form-actions"><a href="{{ route('inquiries.create') }}">Tilbage</a><button type="submit">Fortsæt <span aria-hidden="true">→</span></button></div>
</form>
@endsection
