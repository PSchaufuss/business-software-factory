@extends('layouts.portal')

@section('title', 'Tak for forespørgslen · Business Software Factory')

@section('content')
<div class="card">
    <h1>Tak for jeres forespørgsel</h1>
    <p>Vi har modtaget jeres svar og gennemgår behovet.</p>
    <p>I kan forvente en tilbagemelding eller et tilbud inden for fem hverdage.</p>
    <a class="button" href="{{ route('inquiries.create') }}">Til forsiden</a>
</div>
@endsection
