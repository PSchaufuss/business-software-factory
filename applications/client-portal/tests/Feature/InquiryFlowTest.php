<?php

namespace Tests\Feature;

use App\Models\Inquiry;
use App\Models\User;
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

    public function test_a_synthetic_inquiry_is_saved_and_confirmed(): void
    {
        $this->get('/')->assertOk()->assertSee('Hvem skal stå for hosting?');

        $this->post(route('inquiries.store'), $this->validInquiry())
            ->assertRedirect(route('inquiries.thank-you'));

        $inquiry = Inquiry::sole();
        $this->assertSame(['website', 'web_app'], $inquiry->solution_types);
        $this->assertSame('include_offer', $inquiry->hosting);
        $this->assertSame('12345678', $inquiry->cvr);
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

        $this->post(route('inquiries.store'), $invalid)
            ->assertSessionHasErrors(['phone', 'cvr', 'solution_types', 'capabilities.1']);
        $this->get(route('inquiries.create'))->assertOk()->assertSee('call me');
        $this->assertDatabaseCount('inquiries', 0);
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
