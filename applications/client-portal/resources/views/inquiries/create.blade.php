@extends('layouts.portal')

@section('title', 'Jeres digitale løsning · Business Software Factory')

@section('content')
<div class="page-intro">
    <span class="eyebrow">Forespørgsel</span>
    <h1>Jeres digitale løsning</h1>
    <p>Fortæl kort, hvad virksomheden har brug for. Jeres valg hjælper os med at afklare løsning og pris.</p>
</div>
<nav class="steps" aria-label="Formulartrin"><span class="current">1 · Behov</span><span>2 · Uddybning</span><span>3 · Kontakt</span></nav>

<form action="{{ route('inquiries.start') }}" method="post" class="card form-card">
    @csrf
    @if ($errors->any())<p class="error-summary" role="alert">Gennemgå de markerede svar.</p>@endif

    @foreach (['solution_types' => ['Hvilke løsninger har jeres virksomhed brug for?', 'Vælg gerne flere.'], 'intended_users' => ['Hvem skal bruge løsningen?', 'Vælg gerne flere.'], 'capabilities' => ['Hvad skal løsningen kunne?', 'Vælg det, I forventer at få brug for.']] as $group => [$heading, $help])
        <section class="form-section">
            <fieldset>
                <legend>{{ $heading }}</legend>
                <p class="hint">{{ $help }}</p>
                <div class="choice-list">
                    @foreach (config("inquiry.$group") as $value => $label)
                        <div class="choice-row">
                            <label><input type="checkbox" name="{{ $group }}[]" value="{{ $value }}" @checked(in_array($value, old($group, $answers[$group] ?? [])))><span>{{ $label }}</span></label>
                            @if($value === 'other')
                                <div class="other-field"><label for="{{ $group }}_other">Beskriv kort</label><input id="{{ $group }}_other" name="{{ $group }}_other" type="text" maxlength="500" value="{{ old($group.'_other', $answers[$group.'_other'] ?? '') }}"></div>
                            @endif
                        </div>
                    @endforeach
                </div>
                @error($group)<p class="error">{{ $message }}</p>@enderror
                @if($errors->has($group.'.*'))<p class="error">{{ $errors->first($group.'.*') }}</p>@endif
                @error($group.'_other')<p class="error">{{ $message }}</p>@enderror
            </fieldset>
        </section>
    @endforeach

    @foreach (['starting_points' => ['Hvad er jeres udgangspunkt?', 'starting_point'], 'hosting' => ['Hvem skal stå for hosting?', 'hosting'], 'maintenance' => ['Hvem skal stå for vedligeholdelse?', 'maintenance']] as $group => [$heading, $name])
        <section class="form-section">
            <fieldset>
                <legend>{{ $heading }}</legend>
                <div class="choice-list">
                    @foreach (config("inquiry.$group") as $value => $label)
                        <div class="choice-row">
                            <label><input type="radio" name="{{ $name }}" value="{{ $value }}" @checked(old($name, $answers[$name] ?? null) === $value)><span>{{ $label }}</span></label>
                            @if($value === 'other')
                                <div class="other-field"><label for="{{ $name }}_other">Beskriv kort</label><input id="{{ $name }}_other" name="{{ $name }}_other" type="text" maxlength="500" value="{{ old($name.'_other', $answers[$name.'_other'] ?? '') }}"></div>
                            @endif
                        </div>
                    @endforeach
                </div>
                @error($name)<p class="error">{{ $message }}</p>@enderror
                @error($name.'_other')<p class="error">{{ $message }}</p>@enderror
            </fieldset>
        </section>
    @endforeach

    <section class="form-section">
        <h2>Beskriv formålet</h2>
        <p class="hint">Hvilket problem skal løsningen hjælpe med?</p>
        <label class="field-label" for="description">Jeres beskrivelse</label>
        <textarea id="description" name="description" rows="6" minlength="30" maxlength="5000" required>{{ old('description', $answers['description'] ?? '') }}</textarea>
        @error('description')<p class="error">{{ $message }}</p>@enderror
    </section>
    <div class="form-actions"><button type="submit">Fortsæt <span aria-hidden="true">→</span></button></div>
</form>
@endsection
