<?php

namespace Tests\Feature;

use App\Models\Inquiry;
use App\Models\User;
use App\Support\InquiryQuestions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class InquiryFlowTest extends TestCase
{
    use RefreshDatabase;

    private function validInquiry(): array
    {
        return [
            'business_name' => 'Example Workshop',
            'contact_name' => 'Alex Example',
            'email' => 'alex@example.test',
            'phone' => '+45 12 34 56 78',
            'cvr' => '12345678',
            'description' => 'We need a portal where customers can request appointments and see updates.',
            'solution_types' => ['website', 'web_app'],
            'intended_users' => ['customers', 'employees'],
            'capabilities' => ['booking', 'payments'],
            'starting_point' => 'new',
            'hosting' => 'include_offer',
            'maintenance' => 'undecided',
        ];
    }

    public function test_suite_uses_an_isolated_in_memory_database(): void
    {
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
    }

    private function startInquiry(array $answers = []): void
    {
        $this->post(route('inquiries.start'), array_merge($this->validInquiry(), $answers))
            ->assertRedirect(route('inquiries.details'));
    }

    private function clarifyInquiry(array $answers = []): void
    {
        $this->post(route('inquiries.clarify'), ['clarifications' => array_merge([
            'priority' => 'The booking flow matters most.',
            'payments' => 'One-time payments.',
            'booking' => 'Customers should book a visit.',
        ], $answers)])->assertRedirect(route('inquiries.review'));
    }

    public function test_a_synthetic_inquiry_is_saved_and_confirmed(): void
    {
        $this->get('/')->assertOk()->assertSee('Hvem skal stå for hosting?');

        $this->startInquiry();
        $this->get(route('inquiries.details'))->assertOk()->assertSee('Hvad skal kunne bookes');
        $this->clarifyInquiry();
        $this->get(route('inquiries.review'))->assertOk()->assertSee('Kontakt og gennemgang');
        $this->post(route('inquiries.store'), $this->validInquiry())
            ->assertRedirect(route('inquiries.thank-you'));

        $inquiry = Inquiry::sole();
        $this->assertSame(['website', 'web_app'], $inquiry->solution_types);
        $this->assertSame('include_offer', $inquiry->hosting);
        $this->assertSame('12345678', $inquiry->cvr);
        $this->assertSame('One-time payments.', $inquiry->clarifications['payments']);
        $this->get(route('inquiries.review'))->assertRedirect(route('inquiries.create'));
        $this->get(route('inquiries.thank-you'))->assertOk()->assertSee('Tak for jeres forespørgsel');
    }

    public function test_invalid_or_conflicting_answers_are_not_saved(): void
    {
        $invalid = array_merge($this->validInquiry(), [
            'phone' => 'call me',
            'cvr' => '123',
            'solution_types' => ['website', 'not_sure'],
            'capabilities' => ['payments', 'unexpected'],
        ]);

        $this->post(route('inquiries.start'), $invalid)
            ->assertSessionHasErrors(['solution_types', 'capabilities.1']);
        $this->startInquiry();
        $this->clarifyInquiry();
        $this->post(route('inquiries.store'), $invalid)
            ->assertSessionHasErrors(['phone', 'cvr']);
        $this->get(route('inquiries.review'))->assertOk()->assertSee('call me');
        $this->assertDatabaseCount('inquiries', 0);
    }

    public function test_other_answers_are_required_when_selected_and_saved_for_review(): void
    {
        $this->post(route('inquiries.start'), array_merge($this->validInquiry(), [
            'solution_types' => ['website', 'other'],
            'starting_point' => 'other',
        ]))->assertSessionHasErrors(['solution_types_other', 'starting_point_other']);

        $this->startInquiry([
            'solution_types' => ['website', 'other'],
            'solution_types_other' => 'A digital kiosk',
            'intended_users' => ['other'],
            'intended_users_other' => 'Volunteers',
            'capabilities' => ['other'],
            'capabilities_other' => 'Offline access',
            'starting_point' => 'other',
            'starting_point_other' => 'Partly built',
            'hosting' => 'other',
            'hosting_other' => 'Shared hosting',
            'maintenance' => 'other',
            'maintenance_other' => 'Internal team plus support',
        ]);
        $this->post(route('inquiries.clarify'), ['clarifications' => ['priority' => 'Offline access first.']])
            ->assertRedirect(route('inquiries.review'));
        $this->post(route('inquiries.store'), $this->validInquiry())->assertRedirect(route('inquiries.thank-you'));

        $inquiry = Inquiry::sole();
        $this->assertSame('A digital kiosk', $inquiry->solution_types_other);
        $this->assertSame('Internal team plus support', $inquiry->maintenance_other);
        $owner = User::factory()->create(['is_owner' => true]);
        $this->actingAs($owner)->get(route('owner.inquiries.show', $inquiry))
            ->assertOk()->assertSee('A digital kiosk')->assertSee('Offline access first.');
    }

    public function test_follow_up_questions_are_relevant_and_limited_to_five(): void
    {
        $questions = InquiryQuestions::forAnswers([
            'starting_point' => 'extend',
            'solution_types' => ['mobile_app'],
            'capabilities' => ['integrations', 'ai', 'payments', 'booking', 'notifications'],
        ]);

        $this->assertCount(5, $questions);
        $this->assertArrayHasKey('existing_solution', $questions);
        $this->assertArrayHasKey('integrations', $questions);
        $this->assertArrayHasKey('ai', $questions);
        $this->assertArrayHasKey('payments', $questions);
    }

    public function test_original_answers_are_visible_only_to_the_owner_and_can_be_deleted(): void
    {
        $inquiry = Inquiry::create($this->validInquiry());

        $this->get(route('owner.inquiries.index'))->assertRedirect(route('owner.login'));
        $this->get(route('owner.inquiries.show', $inquiry))->assertRedirect(route('owner.login'));

        $ordinaryUser = User::factory()->create();
        $this->actingAs($ordinaryUser)->get(route('owner.inquiries.show', $inquiry))->assertForbidden();

        $owner = User::factory()->create(['is_owner' => true]);
        $this->actingAs($owner)->get(route('owner.inquiries.index'))->assertOk()->assertSee('Example Workshop');
        $this->actingAs($owner)->get(route('owner.inquiries.show', $inquiry))
            ->assertOk()->assertSee('We need a portal')->assertSee('alex@example.test');
        $this->actingAs($owner)->delete(route('owner.inquiries.destroy', $inquiry))
            ->assertRedirect(route('owner.inquiries.index'));
        $this->assertDatabaseCount('inquiries', 0);
    }

    public function test_only_an_owner_account_can_sign_in_to_the_review_view(): void
    {
        User::factory()->create(['email' => 'member@example.test']);
        $owner = User::factory()->create(['email' => 'owner@example.test', 'is_owner' => true]);

        $this->post(route('owner.login.store'), ['email' => 'member@example.test', 'password' => 'password'])
            ->assertSessionHasErrors('email');
        $this->assertGuest();

        $this->post(route('owner.login.store'), ['email' => $owner->email, 'password' => 'password'])
            ->assertRedirect(route('owner.inquiries.index'));
        $this->assertAuthenticatedAs($owner);
    }
}
