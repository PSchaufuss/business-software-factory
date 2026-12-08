@extends('layouts.portal')

@section('title', 'Inquiry · Business Software Factory')

@section('content')
<p><a href="{{ route('owner.inquiries.index') }}">← Back to inquiries</a></p>
<h1>{{ $inquiry->business_name }}</h1>
<p class="muted">Submitted {{ $inquiry->created_at->format('Y-m-d H:i') }}. Original answers, without AI assessment.</p>

<div class="card">
    <h2>Request</h2>
    <dl>
        <dt>Description</dt><dd>{{ $inquiry->description }}</dd>
        @foreach(['solution_types' => 'Solution type', 'intended_users' => 'Intended users', 'capabilities' => 'Desired capabilities'] as $group => $heading)
            <dt>{{ $heading }}</dt>
            <dd>@foreach($inquiry->$group as $value){{ config("inquiry.$group.$value", $value) }}@if($value === 'other') — {{ $inquiry->{$group.'_other'} }}@endif@unless($loop->last), @endunless @endforeach</dd>
        @endforeach
        <dt>Starting point</dt><dd>{{ config('inquiry.starting_points.'.$inquiry->starting_point, $inquiry->starting_point) }}@if($inquiry->starting_point === 'other') — {{ $inquiry->starting_point_other }}@endif</dd>
        <dt>Hosting</dt><dd>{{ config('inquiry.hosting.'.$inquiry->hosting, $inquiry->hosting) }}@if($inquiry->hosting === 'other') — {{ $inquiry->hosting_other }}@endif</dd>
        <dt>Maintenance</dt><dd>{{ config('inquiry.maintenance.'.$inquiry->maintenance, $inquiry->maintenance) }}@if($inquiry->maintenance === 'other') — {{ $inquiry->maintenance_other }}@endif</dd>
    </dl>
</div>
<div class="card">
    <h2>Clarifications</h2>
    <dl>
        @foreach(\App\Support\InquiryQuestions::forAnswers(['starting_point' => $inquiry->starting_point, 'solution_types' => $inquiry->solution_types, 'capabilities' => $inquiry->capabilities]) as $key => $question)
            <dt>{{ $question }}</dt><dd>{{ $inquiry->clarifications[$key] ?? 'Not answered' }}</dd>
        @endforeach
    </dl>
</div>
<div class="card">
    <h2>Contact</h2>
    <dl>
        <dt>Business</dt><dd>{{ $inquiry->business_name }}</dd>
        <dt>Contact person</dt><dd>{{ $inquiry->contact_name }}</dd>
        <dt>Email</dt><dd>{{ $inquiry->email }}</dd>
        <dt>Phone</dt><dd>{{ $inquiry->phone }}</dd>
        <dt>CVR</dt><dd>{{ $inquiry->cvr ?: 'Not provided' }}</dd>
    </dl>
</div>
<form action="{{ route('owner.inquiries.destroy', $inquiry) }}" method="post" onsubmit="return confirm('Delete this inquiry permanently?')">
    @csrf @method('DELETE')
    <button class="danger" type="submit">Delete inquiry</button>
</form>
@endsection
