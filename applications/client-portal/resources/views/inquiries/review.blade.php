@extends('layouts.portal')

@section('title', 'Kontakt · Business Software Factory')

@section('content')
<div class="page-intro"><span class="eyebrow">Forespørgsel</span><h1>Kontakt og gennemgang</h1><p>Gennemgå jeres svar, og udfyld kontaktoplysningerne. Så vender vi tilbage med et tilbud.</p></div>
<nav class="steps" aria-label="Formulartrin"><a href="{{ route('inquiries.create') }}">1 · Behov</a><a href="{{ route('inquiries.details') }}">2 · Uddybning</a><span class="current">3 · Kontakt</span></nav>

<div class="card review-card">
    <h2>Jeres svar</h2>
    <dl>
        @foreach(['solution_types' => 'Løsning', 'intended_users' => 'Brugere', 'capabilities' => 'Funktioner'] as $group => $heading)
            <dt>{{ $heading }}</dt><dd>@foreach($answers[$group] as $value){{ config("inquiry.$group.$value") }}@if($value === 'other') — {{ $answers[$group.'_other'] }}@endif@unless($loop->last), @endunless @endforeach</dd>
        @endforeach
        @foreach(['starting_point' => ['Udgangspunkt', 'starting_points'], 'hosting' => ['Hosting', 'hosting'], 'maintenance' => ['Vedligeholdelse', 'maintenance']] as $field => [$heading, $group])
            <dt>{{ $heading }}</dt><dd>{{ config("inquiry.$group.".$answers[$field]) }}@if($answers[$field] === 'other') — {{ $answers[$field.'_other'] }}@endif</dd>
        @endforeach
        <dt>Formål</dt><dd>{{ $answers['description'] }}</dd>
        @foreach($questions as $key => $question)
            <dt>{{ $question }}</dt><dd>{{ ($clarifications[$key] ?? null) ?: 'Endnu ikke afklaret' }}</dd>
        @endforeach
    </dl>
    <a href="{{ route('inquiries.create') }}">Ret behov</a> · <a href="{{ route('inquiries.details') }}">Ret uddybning</a>
</div>

<form action="{{ route('inquiries.store') }}" method="post" class="card form-card">
    @csrf
    <h2>Kontaktoplysninger</h2>
    <div class="fields">
        @foreach (['business_name' => ['Virksomhedsnavn', 'text', 'organization'], 'contact_name' => ['Kontaktperson', 'text', 'name'], 'email' => ['E-mail', 'email', 'email'], 'phone' => ['Telefonnummer', 'tel', 'tel'], 'cvr' => ['CVR-nummer (valgfrit)', 'text', 'off']] as $name => [$label, $type, $autocomplete])
            <div class="field">
                <label for="{{ $name }}">{{ $label }} @if($name !== 'cvr')* @endif</label>
                <input id="{{ $name }}" name="{{ $name }}" type="{{ $type }}" autocomplete="{{ $autocomplete }}" value="{{ old($name) }}" @if($name !== 'cvr') required @endif @if($name === 'phone') aria-describedby="phone-help" @endif>
                @if($name === 'phone')
                    <small id="phone-help">Vi beder om dit telefonnummer, så vi kan ringe til dig om din henvendelse.</small>
                @endif
                @error($name)<p class="error">{{ $message }}</p>@enderror
            </div>
        @endforeach
    </div>
    <div class="form-actions"><a href="{{ route('inquiries.details') }}">Tilbage</a><button type="submit">Send forespørgsel</button></div>
</form>
@endsection
