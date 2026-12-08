@extends('layouts.portal')

@section('title', 'Beskriv jeres behov · Business Software Factory')

@section('content')
<h1>Fortæl os om jeres digitale løsning</h1>
<p class="muted">Beskriv kort, hvad I ønsker. Valgene hjælper med at forstå behovet og er ikke et løfte om bestemte funktioner eller en pris. Dette er foreløbig en lokal demonstration med fiktive virksomheder.</p>

<form action="{{ route('inquiries.store') }}" method="post">
    @csrf
    @if ($errors->any())
        <div class="card" role="alert">
            <strong>Gennemgå de markerede felter, før I sender.</strong>
        </div>
    @endif

    @foreach (['solution_types' => ['Hvilken digital løsning søger I?', 'Vælg gerne flere.'], 'intended_users' => ['Hvem skal bruge løsningen?', 'Vælg gerne flere.'], 'capabilities' => ['Hvilke funktioner forventer I?', 'Vælg gerne flere. Detaljerne kan afklares senere.']] as $group => [$heading, $help])
        <section class="card">
            <fieldset>
                <legend>{{ $heading }}</legend>
                <small>{{ $help }}</small>
                <div class="choices">
                    @foreach (config("inquiry.$group") as $value => $label)
                        <label class="choice"><input type="checkbox" name="{{ $group }}[]" value="{{ $value }}" @checked(in_array($value, old($group, [])))> <span>{{ $label }}</span></label>
                    @endforeach
                </div>
                @error($group)<p class="error">{{ $message }}</p>@enderror
                @error("$group.*")<p class="error">{{ $message }}</p>@enderror
            </fieldset>
        </section>
    @endforeach

    @foreach (['starting_points' => ['Hvad er jeres udgangspunkt?', 'starting_point'], 'hosting' => ['Hvem skal stå for hosting?', 'hosting'], 'maintenance' => ['Hvem skal stå for vedligeholdelse?', 'maintenance']] as $group => [$heading, $name])
        <section class="card">
            <fieldset>
                <legend>{{ $heading }}</legend>
                <div class="choices">
                    @foreach (config("inquiry.$group") as $value => $label)
                        <label class="choice"><input type="radio" name="{{ $name }}" value="{{ $value }}" @checked(old($name) === $value)> <span>{{ $label }}</span></label>
                    @endforeach
                </div>
                @error($name)<p class="error">{{ $message }}</p>@enderror
            </fieldset>
        </section>
    @endforeach

    <section class="card">
        <h2>Beskriv formålet</h2>
        <p class="muted">Hvilket problem skal løsningen hjælpe med, og hvad ønsker I at opnå?</p>
        <div class="field">
            <label for="description">Jeres beskrivelse *</label>
            <textarea id="description" name="description" rows="7" minlength="30" maxlength="5000" required>{{ old('description') }}</textarea>
            @error('description')<p class="error">{{ $message }}</p>@enderror
        </div>
    </section>

    <section class="card">
        <h2>Kontaktoplysninger</h2>
        <div class="fields">
            @foreach (['business_name' => ['Virksomhedsnavn', 'text', 'organization'], 'contact_name' => ['Kontaktperson', 'text', 'name'], 'email' => ['E-mail', 'email', 'email'], 'phone' => ['Telefonnummer', 'tel', 'tel'], 'cvr' => ['CVR-nummer (valgfrit)', 'text', 'off']] as $name => [$label, $type, $autocomplete])
                <div class="field">
                    <label for="{{ $name }}">{{ $label }} @if($name !== 'cvr')* @endif</label>
                    <input id="{{ $name }}" name="{{ $name }}" type="{{ $type }}" autocomplete="{{ $autocomplete }}" value="{{ old($name) }}" @if($name !== 'cvr') required @endif>
                    @error($name)<p class="error">{{ $message }}</p>@enderror
                </div>
            @endforeach
        </div>
    </section>

    <p class="muted">* Skal udfyldes. Brug kun fiktive oplysninger i denne lokale prototype.</p>
    <button type="submit">Send forespørgsel</button>
</form>
@endsection
